import { getServiceSupabase } from './supabase/service.server'

/** False while only invited people can create an account (signup_settings, enforced by check_signup_allowed). */
export async function signupIsOpen(): Promise<boolean> {
  const { data, error } = await getServiceSupabase().from('signup_settings').select('open').single()
  if (error) throw error
  return data.open
}
