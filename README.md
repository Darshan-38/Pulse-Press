# Pulse & Press
News website with category-wise news powered by GNews API.

## Vercel Deployment
Set `GNEWS_API_KEY` in your Vercel project **Environment Variables**; the serverless function at `api/news.js` (`/api/news`) reads `process.env.GNEWS_API_KEY` and proxies requests to GNews securely.
