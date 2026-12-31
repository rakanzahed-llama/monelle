/** How an invitation link looks: 32 random bytes. Anything else can't be one of ours. */
export const INVITE_TOKEN = /^[\w-]{43}$/

/** Supabase hides our own reason (check_signup_allowed) behind this general one. */
export const refusedNewUser = (params: URLSearchParams): boolean => /database error saving new user/i.test(params.get('error_description') ?? '')
