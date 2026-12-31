import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { asyncHandler } from '../utils/asyncHandler';
import { ApiResponse } from '../utils/ApiResponse';
import { supabase } from '../config/database';
import imagekit from '../config/imagekit';
import razorpayInstance from '../config/razorpay';
import { env } from '../config/env';
import { ApiError } from '../utils/ApiError';
import {
  VerificationStatus,
  BookingStatus,
  DisputeStatus,
  DEFAULT_MATCH_WEIGHTS,
  PLATFORM_DEFAULTS,
} from '../utils/constants';
import { MAX_UPLOAD_SIZE_BYTES } from '../middleware/upload';
import notificationService from '../services/notification.service';

/**
 * GET /api/admin/users
 */
export const getUsers = asyncHandler(async (req: Request, res: Response) => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const from = (page - 1) * limit;
  const to = from + limit - 1;
  const role = (req.query.role as string)?.toLowerCase();
  const search = req.query.search as string;

  if (role === 'customer' || role === 'worker' || role === 'admin') {
    const table = role === 'admin' ? 'admins' : (role === 'worker' ? 'workers' : 'customers');
    let query = supabase.from(table).select('*', { count: 'exact' });
    
    if (search) {
      if (role === 'admin') {
        query = query.or(`name.ilike.%${search}%,email.ilike.%${search}%`);
      } else {
        query = query.or(`name.ilike.%${search}%,email.ilike.%${search}%,phone.ilike.%${search}%`);
      }
    }

    const { data: users, count, error } = await query
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) throw new ApiError(500, `Failed to fetch ${table}`);

    const mappedUsers = (users || []).map(u => ({ ...u, role: role.toUpperCase() }));
    res.json(ApiResponse.paginated(mappedUsers, count || 0, page, limit));
    return;
  }

  // If no specific role requested, combine customers and workers (admin dashboard typically wants this)
  let custQuery = supabase.from('customers').select('*', { count: 'exact' });
  let workQuery = supabase.from('workers').select('*', { count: 'exact' });

  if (search) {
    const condition = `name.ilike.%${search}%,email.ilike.%${search}%,phone.ilike.%${search}%`;
    custQuery = custQuery.or(condition);
    workQuery = workQuery.or(condition);
  }

  const [custRes, workRes] = await Promise.all([
    custQuery.order('created_at', { ascending: false }).range(0, limit),
    workQuery.order('created_at', { ascending: false }).range(0, limit)
  ]);

  if (custRes.error) throw new ApiError(500, 'Failed to fetch customers');
  if (workRes.error) throw new ApiError(500, 'Failed to fetch workers');

  let combined = [
    ...(custRes.data || []).map(u => ({ ...u, role: 'CUSTOMER' })),
    ...(workRes.data || []).map(u => ({ ...u, role: 'WORKER' }))
  ];

  combined.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  const totalCount = (custRes.count || 0) + (workRes.count || 0);

  // Poor man's pagination for combined lists (suitable for basic admin panel)
  const paginatedCombined = combined.slice(from, to + 1);

  res.json(ApiResponse.paginated(paginatedCombined, totalCount, page, limit));
});

/**
 * PATCH /api/admin/users/:id
 */
export const updateUser = asyncHandler(async (req: Request, res: Response) => {
  const { isActive } = req.body;
  let updatedUser = null;

  // Try updating in customers table
  const { data: customer } = await supabase.from('customers').update({ is_active: isActive }).eq('id', req.params.id).select().maybeSingle();
  if (customer) updatedUser = { ...customer, role: 'CUSTOMER' };
  else {
    // Try updating in workers table
    const { data: worker } = await supabase.from('workers').update({ is_active: isActive }).eq('id', req.params.id).select().maybeSingle();
    if (worker) updatedUser = { ...worker, role: 'WORKER' };
    else {
      // Try updating in admins table
      const { data: admin } = await supabase.from('admins').update({ is_active: isActive }).eq('id', req.params.id).select().maybeSingle();
      if (admin) updatedUser = { ...admin, role: 'ADMIN' };
    }
  }

  if (!updatedUser) throw ApiError.notFound('User not found in any role');

  res.json(
    new ApiResponse(200, req.t?.('admin.userUpdated') || 'User updated', updatedUser)
  );
});

/**
 * DELETE /api/admin/users/:id
 * Permanently removes a user (customer, worker, or admin) and cleans up dependent records.
 */
export const deleteUser = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.params.id;
  const requestedRole = typeof req.query.role === 'string' ? req.query.role.toLowerCase() : undefined;

  if (userId === req.user!.userId) {
    throw ApiError.badRequest('You cannot delete your own admin account');
  }

  // Determine which table owns this user ID
  let role: 'customer' | 'worker' | 'admin' | null = null;
  let table: 'customers' | 'workers' | 'admins' | null = null;
  let userRecord: { id: string; name?: string; email?: string } | null = null;

  const candidates: Array<{ role: 'customer' | 'worker' | 'admin'; table: 'customers' | 'workers' | 'admins' }> =
    requestedRole === 'customer'
      ? [{ role: 'customer', table: 'customers' }]
      : requestedRole === 'worker'
        ? [{ role: 'worker', table: 'workers' }]
        : requestedRole === 'admin'
          ? [{ role: 'admin', table: 'admins' }]
          : [
              { role: 'customer', table: 'customers' },
              { role: 'worker', table: 'workers' },
              { role: 'admin', table: 'admins' },
            ];

  for (const c of candidates) {
    const { data } = await supabase
      .from(c.table)
      .select('id, name, email')
      .eq('id', userId)
      .maybeSingle();
    if (data) {
      role = c.role;
      table = c.table;
      userRecord = data;
      break;
    }
  }

  if (!role || !table || !userRecord) {
    throw ApiError.notFound('User not found');
  }

  // Helper that ignores missing-table errors while surfacing real failures
  const isRealDbError = (err: any): err is { message: string; code?: string } =>
    Boolean(err && err.code !== '42P01' && err.code !== 'PGRST205');

  const safeDelete = async (tbl: string, col: string, val: string | string[]) => {
    const query = Array.isArray(val)
      ? supabase.from(tbl).delete().in(col, val)
      : supabase.from(tbl).delete().eq(col, val);
    const { error } = await query;
    if (isRealDbError(error)) {
      throw new ApiError(500, `Failed to clean up ${tbl}: ${error.message}`);
    }
  };

  if (role === 'customer' || role === 'worker') {
    const fkCol = role === 'customer' ? 'customer_id' : 'worker_id';

    // Find all bookings involving this user so dependent booking rows can be removed first
    const { data: bookings, error: bookingsErr } = await supabase
      .from('bookings')
      .select('id')
      .eq(fkCol, userId);

    if (isRealDbError(bookingsErr)) {
      throw new ApiError(500, `Failed to inspect bookings: ${bookingsErr.message}`);
    }

    const bookingIds = (bookings || []).map((b: any) => b.id);
    if (bookingIds.length > 0) {
      await safeDelete('reviews', 'booking_id', bookingIds);
      await safeDelete('payments', 'booking_id', bookingIds);
      await safeDelete('worker_earnings', 'booking_id', bookingIds);
      await safeDelete('disputes', 'booking_id', bookingIds);
    }

    // Delete direct user-owned rows
    await safeDelete('reviews', fkCol, userId);
    await safeDelete('payments', fkCol, userId);
    await safeDelete('notifications', fkCol, userId);
    await safeDelete('ai_match_logs', fkCol, userId);
    await safeDelete(
      'disputes',
      role === 'customer' ? 'raised_by_customer' : 'raised_by_worker',
      userId
    );

    if (role === 'worker') {
      await safeDelete('worker_earnings', 'worker_id', userId);
      await safeDelete('skill_verifications', 'worker_id', userId);
      await safeDelete('votes', 'worker_id', userId);

      // Remove votes under any policies created by this worker, then those policies
      const { data: policies, error: polErr } = await supabase
        .from('policy_votes')
        .select('id')
        .eq('created_by', userId);

      if (isRealDbError(polErr)) {
        throw new ApiError(500, `Failed to inspect policy_votes: ${polErr.message}`);
      }

      const policyIds = (policies || []).map((p: any) => p.id);
      if (policyIds.length > 0) {
        await safeDelete('votes', 'policy_id', policyIds);
        await safeDelete('policy_votes', 'id', policyIds);
      }
    }

    if (bookingIds.length > 0) {
      await safeDelete('bookings', 'id', bookingIds);
    }
  } else {
    // Admin: clear review/resolution references rather than deleting history
    await supabase.from('skill_verifications').update({ reviewed_by: null }).eq('reviewed_by', userId);
    await supabase.from('disputes').update({ resolved_by: null }).eq('resolved_by', userId);
  }

  const { error: deleteErr } = await supabase.from(table).delete().eq('id', userId);
  if (deleteErr) {
    throw new ApiError(500, `Failed to delete ${role}: ${deleteErr.message}`);
  }

  res.json(
    new ApiResponse(200, 'User removed from database', {
      id: userRecord.id,
      name: userRecord.name,
      email: userRecord.email,
      role: role.toUpperCase(),
    })
  );
});

/**
 * PATCH /api/admin/workers/verify/:id
 */
export const verifyWorker = asyncHandler(async (req: Request, res: Response) => {
  const { verificationStatus } = req.body;

  if (!Object.values(VerificationStatus).includes(verificationStatus)) {
    throw ApiError.badRequest('Invalid verification status');
  }

  const { data: worker, error } = await supabase
    .from('workers')
    .update({ verification_status: verificationStatus })
    .eq('id', req.params.id)
    .select()
    .maybeSingle();

  if (error || !worker) throw ApiError.notFound('Worker not found');

  // Notify worker
  await notificationService.notifyVerificationUpdate(
    worker.id,
    verificationStatus
  );

  res.json(
    new ApiResponse(
      200,
      req.t?.('admin.workerVerified') || 'Worker verification updated',
      worker
    )
  );
});

/**
 * GET /api/admin/skill-verification
 */
export const getSkillVerifications = asyncHandler(
  async (req: Request, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;
    const status = String(req.query.status || VerificationStatus.PENDING).toUpperCase();

    if (!Object.values(VerificationStatus).includes(status as VerificationStatus)) {
      throw ApiError.badRequest('Invalid verification status');
    }

    const { data: verifications, count, error } = await supabase
      .from('skill_verifications')
      .select(
        '*, worker:workers!worker_id(id, name, email, phone, profile_image, address, experience, skills, verification_status, verification_video_url, cooperative_member, created_at), reviewer:admins!reviewed_by(name)',
        { count: 'exact' }
      )
      .eq('verification_status', status)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) throw new ApiError(500, 'Failed to fetch verifications: ' + error.message);

    res.json(ApiResponse.paginated(verifications, count || 0, page, limit));
  }
);

/**
 * PATCH /api/admin/skill-verification/:id
 */
export const reviewSkillVerification = asyncHandler(
  async (req: Request, res: Response) => {
    const verificationStatus = String(req.body.verificationStatus || '').toUpperCase();
    const { reviewerComments } = req.body;

    if (!Object.values(VerificationStatus).includes(verificationStatus as VerificationStatus)) {
      throw ApiError.badRequest('Invalid verification status');
    }

    const { data: verification, error } = await supabase
      .from('skill_verifications')
      .update({
        verification_status: verificationStatus,
        reviewed_by: req.user!.userId,
        reviewer_comments: reviewerComments || '',
      })
      .eq('id', req.params.id)
      .select()
      .maybeSingle();

    if (error || !verification) throw ApiError.notFound('Verification not found');

    // Sync worker's overall verification status on approve or reject
    if (
      verificationStatus === VerificationStatus.APPROVED ||
      verificationStatus === VerificationStatus.REJECTED
    ) {
      await supabase
        .from('workers')
        .update({ verification_status: verificationStatus })
        .eq('id', verification.worker_id);
    }

    // Notify worker
    await notificationService.notifyVerificationUpdate(
      verification.worker_id,
      verificationStatus
    );

    res.json(
      new ApiResponse(
        200,
        req.t?.('admin.skillVerificationUpdated') || 'Verification updated',
        verification
      )
    );
  }
);

/**
 * GET /api/admin/disputes
 */
export const getAdminDisputes = asyncHandler(
  async (req: Request, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;
    const status = req.query.status as string;

    let query = supabase
      .from('disputes')
      .select('*, booking:bookings!booking_id(*), resolved_by_admin:admins!resolved_by(name)', { count: 'exact' });

    if (status) query = query.eq('status', status);

    const { data: disputes, count, error } = await query
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) throw new ApiError(500, 'Failed to fetch disputes');

    res.json(ApiResponse.paginated(disputes, count || 0, page, limit));
  }
);

/**
 * PATCH /api/admin/disputes/:id/resolve
 */
export const resolveAdminDispute = asyncHandler(
  async (req: Request, res: Response) => {
    const { resolution } = req.body;

    const { data: dispute, error } = await supabase
      .from('disputes')
      .update({
        status: DisputeStatus.RESOLVED,
        resolution,
        resolved_by: req.user!.userId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', req.params.id)
      .select()
      .maybeSingle();

    if (error || !dispute) throw ApiError.notFound('Dispute not found');

    await notificationService.notifyDisputeResolved(dispute.raised_by);

    res.json(
      new ApiResponse(200, 'Dispute resolved', dispute)
    );
  }
);

/**
 * GET /api/admin/bookings
 */
export const getAdminBookings = asyncHandler(
  async (req: Request, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const from = (page - 1) * limit;
    const to = from + limit - 1;
    const status = req.query.status as string;

    let query = supabase
      .from('bookings')
      .select('*, customer:customers!customer_id(name, email, phone), worker:workers!worker_id(name, email, phone), service:services!service_id(name, category)', { count: 'exact' });

    if (status) query = query.eq('status', status);

    const { data: bookings, count, error } = await query
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) throw new ApiError(500, 'Failed to fetch bookings');

    res.json(ApiResponse.paginated(bookings, count || 0, page, limit));
  }
);

/**
 * GET /api/admin/payouts
 */
export const getPayouts = asyncHandler(async (req: Request, res: Response) => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const from = (page - 1) * limit;
  const to = from + limit - 1;
  const payoutStatus = req.query.status as string;

  let query = supabase
    .from('worker_earnings')
    .select('*, worker:workers!worker_id(name, email, phone), booking:bookings!booking_id(scheduled_date, amount)', { count: 'exact' });

  if (payoutStatus) query = query.eq('payout_status', payoutStatus);

  const { data: earnings, count, error } = await query
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) throw new ApiError(500, 'Failed to fetch payouts');

  res.json(ApiResponse.paginated(earnings, count || 0, page, limit));
});

/**
 * GET /api/admin/stats
 */
export const getPlatformStats = asyncHandler(
  async (req: Request, res: Response) => {
    const getCount = async (table: string, filter?: { col: string; val: any }) => {
      let q = supabase.from(table).select('*', { count: 'exact', head: true });
      if (filter) q = q.eq(filter.col, filter.val);
      const { count } = await q;
      return count || 0;
    };

    const [
      totalUsers,
      totalCustomers,
      totalWorkers,
      totalBookings,
      completedBookings,
      pendingBookings,
      openDisputes,
      verifiedWorkers,
      pendingVerifications,
    ] = await Promise.all([
      (async () => { const c = await getCount('customers'); const w = await getCount('workers'); const a = await getCount('admins'); return c + w + a; })(),
      getCount('customers'),
      getCount('workers'),
      getCount('bookings'),
      getCount('bookings', { col: 'status', val: BookingStatus.COMPLETED }),
      getCount('bookings', { col: 'status', val: BookingStatus.PENDING }),
      getCount('disputes', { col: 'status', val: DisputeStatus.OPEN }),
      getCount('workers', { col: 'verification_status', val: VerificationStatus.APPROVED }),
      getCount('skill_verifications', { col: 'verification_status', val: VerificationStatus.PENDING }),
    ]);

    const { data: platformFees } = await supabase
      .from('worker_earnings')
      .select('platform_fee');
    const totalRevenue = (platformFees || []).reduce((sum, e) => sum + Number(e.platform_fee), 0);

    const stats = {
      users: {
        total: totalUsers,
        customers: totalCustomers,
        workers: totalWorkers,
      },
      bookings: {
        total: totalBookings,
        completed: completedBookings,
        pending: pendingBookings,
      },
      revenue: {
        totalPlatformFees: totalRevenue,
      },
      disputes: {
        open: openDisputes,
      },
      workers: {
        verified: verifiedWorkers,
        pendingVerifications,
      },
    };

    res.json(
      new ApiResponse(
        200,
        req.t?.('admin.statsFetched') || 'Platform statistics fetched',
        stats
      )
    );
  }
);

/**
 * GET /api/admin/settings
 * Returns the signed-in admin's profile, runtime platform config, and integration status flags.
 */
export const getSettings = asyncHandler(async (req: Request, res: Response) => {
  const { data: admin, error } = await supabase
    .from('admins')
    .select('id, name, email, is_active, created_at, updated_at')
    .eq('id', req.user!.userId)
    .maybeSingle();

  if (error || !admin) throw ApiError.notFound('Admin account not found');

  const supabaseMissing: string[] = [];
  if (!env.SUPABASE_URL) supabaseMissing.push('SUPABASE_URL');
  if (!env.SUPABASE_KEY) supabaseMissing.push('SUPABASE_KEY');

  const imagekitMissing: string[] = [];
  if (!env.IMAGEKIT_PUBLIC_KEY) imagekitMissing.push('IMAGEKIT_PUBLIC_KEY');
  if (!env.IMAGEKIT_PRIVATE_KEY) imagekitMissing.push('IMAGEKIT_PRIVATE_KEY');
  if (!env.IMAGEKIT_URL_ENDPOINT) imagekitMissing.push('IMAGEKIT_URL_ENDPOINT');

  const razorpayMissing: string[] = [];
  if (!env.RAZORPAY_KEY_ID) razorpayMissing.push('RAZORPAY_KEY_ID');
  if (!env.RAZORPAY_KEY_SECRET) razorpayMissing.push('RAZORPAY_KEY_SECRET');

  const aiIsLocal =
    !env.AI_SERVICE_URL ||
    env.AI_SERVICE_URL.includes('localhost') ||
    env.AI_SERVICE_URL.includes('127.0.0.1');

  const settings = {
    admin: { ...admin, role: 'ADMIN' },
    platform: {
      environment: env.NODE_ENV,
      platformFeePercent: Number(env.PLATFORM_FEE_PERCENT) || 0,
      welfareContributionPercent: Number(env.WELFARE_CONTRIBUTION_PERCENT) || 0,
      searchRadiusKm: PLATFORM_DEFAULTS.SEARCH_RADIUS_KM,
      maxSearchRadiusKm: PLATFORM_DEFAULTS.MAX_SEARCH_RADIUS_KM,
      paginationDefaultLimit: PLATFORM_DEFAULTS.PAGINATION_DEFAULT_LIMIT,
      paginationMaxLimit: PLATFORM_DEFAULTS.PAGINATION_MAX_LIMIT,
      maxUploadSizeMb: Math.round(MAX_UPLOAD_SIZE_BYTES / (1024 * 1024)),
      matchWeights: DEFAULT_MATCH_WEIGHTS,
    },
    integrations: {
      supabaseConfigured: supabaseMissing.length === 0,
      supabaseMissing,
      imagekitConfigured: imagekitMissing.length === 0,
      imagekitUploadReady: Boolean(env.IMAGEKIT_PRIVATE_KEY),
      imagekitMissing,
      razorpayConfigured: razorpayMissing.length === 0,
      razorpayMissing,
      aiServiceUrl: env.AI_SERVICE_URL,
      aiServiceIsLocal: aiIsLocal,
    },
  };

  res.json(new ApiResponse(200, 'Settings fetched', settings));
});

/**
 * GET /api/admin/integrations/check
 * Runs live, read-only connectivity checks for all configured integrations.
 */
export const checkIntegrations = asyncHandler(async (_req: Request, res: Response) => {
  type CheckResult = {
    status: 'ok' | 'error' | 'unconfigured' | 'partial';
    message: string;
    latencyMs?: number;
    missing?: string[];
  };

  const withTiming = async (fn: () => Promise<Omit<CheckResult, 'latencyMs'>>): Promise<CheckResult> => {
    const start = Date.now();
    try {
      const result = await fn();
      return { ...result, latencyMs: Date.now() - start };
    } catch (err: any) {
      return {
        status: 'error',
        message: err?.error?.description || err?.message || 'Connection failed',
        latencyMs: Date.now() - start,
      };
    }
  };

  const checkSupabase = withTiming(async () => {
    const missing: string[] = [];
    if (!env.SUPABASE_URL) missing.push('SUPABASE_URL');
    if (!env.SUPABASE_KEY) missing.push('SUPABASE_KEY');
    if (missing.length > 0) {
      return { status: 'unconfigured', message: 'Missing required credentials', missing };
    }
    const { error } = await supabase.from('customers').select('id', { head: true, count: 'exact' });
    if (error) {
      return { status: 'error', message: error.message };
    }
    return { status: 'ok', message: 'Connected and queryable' };
  });

  const checkImageKit = withTiming(async () => {
    const missing: string[] = [];
    if (!env.IMAGEKIT_PUBLIC_KEY) missing.push('IMAGEKIT_PUBLIC_KEY');
    if (!env.IMAGEKIT_PRIVATE_KEY) missing.push('IMAGEKIT_PRIVATE_KEY');
    if (!env.IMAGEKIT_URL_ENDPOINT) missing.push('IMAGEKIT_URL_ENDPOINT');
    if (!env.IMAGEKIT_PRIVATE_KEY) {
      return { status: 'unconfigured', message: 'Private key missing — uploads disabled', missing };
    }
    await imagekit.assets.list({ limit: 1 });
    if (missing.length > 0) {
      return {
        status: 'partial',
        message: 'Uploads work, but optional env vars are missing',
        missing,
      };
    }
    return { status: 'ok', message: 'Authenticated and reachable' };
  });

  const checkRazorpay = withTiming(async () => {
    const missing: string[] = [];
    if (!env.RAZORPAY_KEY_ID) missing.push('RAZORPAY_KEY_ID');
    if (!env.RAZORPAY_KEY_SECRET) missing.push('RAZORPAY_KEY_SECRET');
    if (missing.length > 0) {
      return { status: 'unconfigured', message: 'Missing required API keys', missing };
    }
    await razorpayInstance.orders.all({ count: 1 });
    return { status: 'ok', message: 'API credentials valid' };
  });

  const checkAiService = withTiming(async () => {
    const url = env.AI_SERVICE_URL;
    const isLocal = !url || url.includes('localhost') || url.includes('127.0.0.1');
    if (env.NODE_ENV === 'production' && isLocal) {
      return {
        status: 'unconfigured',
        message: 'AI_SERVICE_URL not set on server (defaulting to localhost:8000)',
        missing: ['AI_SERVICE_URL'],
      };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (response.ok) {
        return { status: 'ok', message: `Reachable (HTTP ${response.status})` };
      }
      return { status: 'error', message: `Responded with HTTP ${response.status}` };
    } finally {
      clearTimeout(timer);
    }
  });

  const [supabaseRes, imagekitRes, razorpayRes, aiServiceRes] = await Promise.all([
    checkSupabase,
    checkImageKit,
    checkRazorpay,
    checkAiService,
  ]);

  res.json(
    new ApiResponse(200, 'Integration checks completed', {
      checkedAt: new Date().toISOString(),
      supabase: supabaseRes,
      imagekit: imagekitRes,
      razorpay: razorpayRes,
      aiService: aiServiceRes,
    })
  );
});

/**
 * PATCH /api/admin/profile
 * Update signed-in admin's name and/or email.
 */
export const updateAdminProfile = asyncHandler(async (req: Request, res: Response) => {
  const adminId = req.user!.userId;
  const rawName = typeof req.body.name === 'string' ? req.body.name.trim() : undefined;
  const rawEmail = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : undefined;

  const updates: Record<string, string> = {};
  if (rawName !== undefined) {
    if (rawName.length < 2 || rawName.length > 100) {
      throw ApiError.badRequest('Name must be between 2 and 100 characters');
    }
    updates.name = rawName;
  }

  if (rawEmail !== undefined) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      throw ApiError.badRequest('Please provide a valid email address');
    }
    const { data: existing } = await supabase
      .from('admins')
      .select('id')
      .eq('email', rawEmail)
      .neq('id', adminId)
      .maybeSingle();

    if (existing) {
      throw ApiError.conflict('Email is already used by another admin account');
    }
    updates.email = rawEmail;
  }

  if (Object.keys(updates).length === 0) {
    throw ApiError.badRequest('No profile updates provided');
  }

  const { data: admin, error } = await supabase
    .from('admins')
    .update(updates)
    .eq('id', adminId)
    .select('id, name, email, is_active, created_at, updated_at')
    .maybeSingle();

  if (error || !admin) {
    throw new ApiError(500, 'Failed to update admin profile: ' + (error?.message || 'Not found'));
  }

  res.json(new ApiResponse(200, 'Admin profile updated', { ...admin, role: 'ADMIN' }));
});

/**
 * PATCH /api/admin/password
 * Change signed-in admin's password after verifying current password.
 */
export const changeAdminPassword = asyncHandler(async (req: Request, res: Response) => {
  const adminId = req.user!.userId;
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || typeof currentPassword !== 'string') {
    throw ApiError.badRequest('Current password is required');
  }
  if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
    throw ApiError.badRequest('New password must be at least 8 characters');
  }
  if (newPassword.length > 128) {
    throw ApiError.badRequest('New password must be at most 128 characters');
  }

  const { data: admin, error } = await supabase
    .from('admins')
    .select('id, password_hash')
    .eq('id', adminId)
    .maybeSingle();

  if (error || !admin) throw ApiError.notFound('Admin account not found');

  const isMatch = await bcrypt.compare(currentPassword, admin.password_hash);
  if (!isMatch) {
    throw ApiError.unauthorized('Current password is incorrect');
  }

  const salt = await bcrypt.genSalt(10);
  const newHash = await bcrypt.hash(newPassword, salt);

  const { error: updateError } = await supabase
    .from('admins')
    .update({ password_hash: newHash })
    .eq('id', adminId);

  if (updateError) {
    throw new ApiError(500, 'Failed to update password: ' + updateError.message);
  }

  res.json(new ApiResponse(200, 'Password updated successfully'));
});

/**
 * GET /api/admin/admins
 * Lists admin accounts without sensitive fields.
 */
export const getAdmins = asyncHandler(async (_req: Request, res: Response) => {
  const { data: admins, error } = await supabase
    .from('admins')
    .select('id, name, email, is_active, created_at')
    .order('created_at', { ascending: true });

  if (error) {
    throw new ApiError(500, 'Failed to fetch admin accounts');
  }

  res.json(new ApiResponse(200, 'Admins fetched', admins || []));
});
