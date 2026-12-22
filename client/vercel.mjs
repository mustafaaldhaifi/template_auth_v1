const server = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');

export const config = {
  cleanUrls: true,
  rewrites: server ? ['/api/register', '/api/verify-code', '/api/resend-code'].map(source => ({ source, destination: server + source })) : [],
};
