export function getFrontendOrigin(
  configuredOrigin = process.env.FRONTEND_URL,
  nodeEnvironment = process.env.NODE_ENV
) {
  const value = configuredOrigin || (nodeEnvironment === 'production' ? '' : 'http://localhost:5173');
  if (!value) {
    throw new Error('FRONTEND_URL is required in production.');
  }

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('FRONTEND_URL must be an absolute HTTP(S) origin.');
  }

  if (!['http:', 'https:'].includes(url.protocol) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('FRONTEND_URL must contain only an HTTP(S) origin.');
  }
  if (nodeEnvironment === 'production' && url.protocol !== 'https:') {
    throw new Error('FRONTEND_URL must use HTTPS in production.');
  }

  return url.origin;
}
