// Vercel Serverless Function (FaaS) proxy for GNews API
// Reads GNEWS_API_KEY (or API_KEY) securely from Vercel Environment Variables.

const GNEWS_BASE_URL = "https://gnews.io/api/v4";
const ALLOWED_CATEGORIES = new Set([
    "general",
    "business",
    "sports",
    "technology",
    "politics"
]);

module.exports = async function handler(req, res) {
    if (req.method !== "GET") {
        res.setHeader("Allow", "GET");
        return res.status(405).json({ error: "Method not allowed. Use GET." });
    }

    const apiKey = (process.env.GNEWS_API_KEY || process.env.API_KEY || "").trim();
    if (!apiKey) {
        return res.status(500).json({
            error: "Missing GNEWS_API_KEY environment variable in Vercel project settings."
        });
    }

    const rawQuery = typeof req.query?.q === "string" ? req.query.q.trim() : "";
    const rawCategory = typeof req.query?.category === "string"
        ? req.query.category.trim().toLowerCase()
        : "general";
    const category = ALLOWED_CATEGORIES.has(rawCategory) ? rawCategory : "general";

    const hasCountryParam = Object.prototype.hasOwnProperty.call(req.query || {}, "country");
    const country = hasCountryParam && typeof req.query.country === "string"
        ? req.query.country.trim().toLowerCase()
        : "in";

    const parsedMax = Number.parseInt(req.query?.max, 10);
    const max = Number.isFinite(parsedMax) && parsedMax >= 1 && parsedMax <= 10 ? parsedMax : 10;

    const countryParam = country ? `&country=${encodeURIComponent(country)}` : "";

    let upstreamUrl;
    if (rawQuery) {
        upstreamUrl = `${GNEWS_BASE_URL}/search?q=${encodeURIComponent(rawQuery)}&lang=en${countryParam}&max=${max}&apikey=${encodeURIComponent(apiKey)}`;
    } else if (category === "politics") {
        upstreamUrl = `${GNEWS_BASE_URL}/search?q=politics&lang=en${countryParam}&max=${max}&apikey=${encodeURIComponent(apiKey)}`;
    } else {
        upstreamUrl = `${GNEWS_BASE_URL}/top-headlines?category=${encodeURIComponent(category)}&lang=en${countryParam}&max=${max}&apikey=${encodeURIComponent(apiKey)}`;
    }

    try {
        const upstreamResponse = await fetch(upstreamUrl, {
            headers: { Accept: "application/json" }
        });

        let data = null;
        try {
            data = await upstreamResponse.json();
        } catch (_) {
            data = null;
        }

        if (!upstreamResponse.ok) {
            const details =
                data && Array.isArray(data.errors) && data.errors.length > 0
                    ? data.errors.join(" ")
                    : `Upstream GNews API error (HTTP ${upstreamResponse.status}).`;
            return res.status(upstreamResponse.status).json({ error: details });
        }

        res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
        return res.status(200).json(data || { articles: [] });
    } catch (error) {
        return res.status(502).json({
            error: "Failed to reach GNews API from serverless function."
        });
    }
};
