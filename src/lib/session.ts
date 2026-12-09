/** Bearer header from the server-issued session token stored at login. Never a vendor credential. */
export function authHeaders(): Record<string, string> {
  try {
    const t = JSON.parse(localStorage.getItem('pmhbl_auth_user') || 'null')?.token;
    return t ? { Authorization: `Bearer ${t}` } : {};
  } catch { return {}; }
}
