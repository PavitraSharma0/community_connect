export async function api(path, { method = 'GET', body } = {}) {
 let response;
 try {
  response = await fetch(`/api${path}`, { method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
 } catch {
  throw new Error('Cannot reach Community Connect. Check your connection and try again.');
 }
 if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('The API is unavailable. Please try again shortly.');
 const data = await response.json();
 if (!response.ok) throw Object.assign(new Error(data.error || 'Request failed.'), { status: response.status });
 return data;
}
