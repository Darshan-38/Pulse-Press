// ========================================
// PULSE & PRESS - NEWS API CONFIGURATION
// ========================================

const API_PROXY_URL = "/api/news";
const BASE_URL = "https://gnews.io/api/v4";
const STORAGE_KEY_NAME = "GNEWS_API_KEY";
let cachedApiKey = null;

// Detect current page category from <body data-category="...">
const pageCategory = (document.body.dataset.category || "general").toLowerCase();

const CATEGORY_LABELS = {
    general: "General",
    business: "Business",
    sports: "Sports",
    technology: "Technology",
    politics: "Politics"
};

// Clean inline SVG fallback only if an individual publisher blocks hotlinking
function createFallbackImageUri(label = "Pulse & Press") {
    const safeLabel = String(label)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">
        <defs>
            <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="#212529"/>
                <stop offset="100%" stop-color="#343a40"/>
            </linearGradient>
        </defs>
        <rect width="800" height="500" fill="url(#g)"/>
        <rect x="310" y="195" width="180" height="6" rx="3" fill="#dc3545"/>
        <text x="400" y="250" text-anchor="middle" fill="#ffffff" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="bold">${safeLabel}</text>
    </svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

// ========================================
// LOAD API KEY FROM .env FILE
// ========================================

async function getApiKey() {
    if (cachedApiKey) return cachedApiKey;

    try {
        const response = await fetch(".env", { cache: "no-store" });
        if (response.ok) {
            const envText = await response.text();
            const match = envText.match(/^\s*(?:GNEWS_API_KEY|API_KEY)\s*=\s*(.+)\s*$/m);
            if (match && match[1]) {
                cachedApiKey = match[1].trim().replace(/^["']|["']$/g, "");
                return cachedApiKey;
            }
        }
    } catch (error) {
        // Ignore fetch errors when opened via file:// or when .env is not served
    }

    const storedKey = localStorage.getItem(STORAGE_KEY_NAME);
    if (storedKey && storedKey.trim()) {
        cachedApiKey = storedKey.trim();
        return cachedApiKey;
    }

    throw new Error("Missing GNEWS_API_KEY. Add it to .env (run via Live Server) or enter it below.");
}

// ========================================
// HELPERS
// ========================================

function buildDirectGNewsUrl({ category = "general", q = "", country = "in", max = 10 } = {}, apiKey) {
    const countryParam = country ? `&country=${encodeURIComponent(country)}` : "";

    if (q) {
        return `${BASE_URL}/search?q=${encodeURIComponent(q)}&lang=en${countryParam}&max=${max}&apikey=${encodeURIComponent(apiKey)}`;
    }

    if (category === "politics") {
        return `${BASE_URL}/search?q=politics&lang=en${countryParam}&max=${max}&apikey=${encodeURIComponent(apiKey)}`;
    }

    return `${BASE_URL}/top-headlines?category=${encodeURIComponent(category)}&lang=en${countryParam}&max=${max}&apikey=${encodeURIComponent(apiKey)}`;
}

async function parseErrorMessage(response, fallbackMessage) {
    try {
        const errBody = await response.json();
        if (errBody && typeof errBody.error === "string" && errBody.error.trim()) {
            return errBody.error.trim();
        }
        if (errBody && Array.isArray(errBody.errors) && errBody.errors.length > 0) {
            return errBody.errors.join(" ");
        }
    } catch (_) {
        // Ignore JSON parse failure on error body
    }
    return fallbackMessage;
}

async function fetchNewsJson({ category = "general", q = "", country = "in", max = 10 } = {}) {
    const params = new URLSearchParams();
    if (q) {
        params.set("q", q);
    } else {
        params.set("category", category);
    }
    params.set("country", country);
    params.set("max", String(max));

    if (window.location.protocol !== "file:") {
        try {
            const proxyResponse = await fetch(`${API_PROXY_URL}?${params.toString()}`, {
                cache: "no-store"
            });

            if (proxyResponse.ok) {
                return await proxyResponse.json();
            }

            // 404/405 indicates a plain static server without Vercel /api serverless functions
            if (proxyResponse.status !== 404 && proxyResponse.status !== 405) {
                const details = await parseErrorMessage(proxyResponse, `HTTP ${proxyResponse.status}`);
                throw new Error(details);
            }
        } catch (error) {
            // Re-throw real API/server errors; fall back only when /api/news is unreachable
            if (error && error.name !== "TypeError") {
                throw error;
            }
        }
    }

    const apiKey = await getApiKey();
    const directUrl = buildDirectGNewsUrl({ category, q, country, max }, apiKey);
    const directResponse = await fetch(directUrl);

    if (!directResponse.ok) {
        const details = await parseErrorMessage(directResponse, `HTTP ${directResponse.status}`);
        throw new Error(details);
    }

    return await directResponse.json();
}

function formatDate(dateString) {
    if (!dateString) return "";

    const parsed = new Date(dateString);
    if (Number.isNaN(parsed.getTime())) return "";

    return parsed.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

function prioritizeRealPhotos(articles) {
    const withPhoto = [];
    const withoutPhoto = [];

    articles.forEach(article => {
        if (article && typeof article.image === "string" && article.image.trim().startsWith("http")) {
            withPhoto.push(article);
        } else {
            withoutPhoto.push(article);
        }
    });

    return [...withPhoto, ...withoutPhoto];
}

function mergeUniqueArticles(primary, secondary) {
    const seen = new Set();
    const merged = [];

    [...primary, ...secondary].forEach(article => {
        if (!article || !article.title) return;
        const key = article.url || article.title;
        if (!seen.has(key)) {
            seen.add(key);
            merged.push(article);
        }
    });

    return prioritizeRealPhotos(merged);
}

function updateBreakingTicker(articles) {
    const marquee = document.querySelector(".breaking marquee");
    if (!marquee || !articles || articles.length === 0) return;

    const headlines = articles
        .slice(0, 5)
        .map(article => article.title)
        .filter(Boolean);

    if (headlines.length > 0) {
        marquee.textContent = headlines.join("   •   ");
    }
}

function attachArticleImage(imgEl, article, category) {
    const categoryLabel = CATEGORY_LABELS[category] || "Pulse & Press";
    const fallbackUri = createFallbackImageUri(categoryLabel);

    imgEl.src = article.image || fallbackUri;
    imgEl.alt = article.title || `${categoryLabel} news photo`;
    imgEl.loading = "lazy";
    imgEl.referrerPolicy = "no-referrer";
    imgEl.onerror = function () {
        this.onerror = null;
        this.src = fallbackUri;
    };
}

// ========================================
// CARD BUILDERS (DIFFERENT SYMMETRICAL TYPES)
// ========================================

function createHeroCard(article, category) {
    const card = document.createElement("div");
    card.className = "card text-bg-dark border-0 rounded-4 overflow-hidden shadow h-100 hero-news-card";

    const image = document.createElement("img");
    image.className = "card-img w-100 h-100 object-fit-cover";
    attachArticleImage(image, article, category);

    const body = document.createElement("div");
    body.className = "card-img-overlay d-flex flex-column justify-content-end p-4 hero-overlay-gradient";

    const badge = document.createElement("span");
    badge.className = "badge bg-danger mb-2 align-self-start";
    const categoryLabel = CATEGORY_LABELS[category] || "Pulse & Press";
    badge.textContent = category === "general" ? "Featured Story" : `Featured ${categoryLabel}`;

    const title = document.createElement("h4");
    title.className = "card-title fw-bold fs-4 text-white mb-2";
    title.textContent = article.title || "Untitled News";

    const metaParts = [];
    if (article.source?.name) metaParts.push(article.source.name);
    const formattedDate = formatDate(article.publishedAt);
    if (formattedDate) metaParts.push(formattedDate);

    const description = document.createElement("p");
    description.className = "card-text small text-light text-opacity-75 mb-3 line-clamp-2";
    description.textContent = article.description || "Read the full story for details.";

    const link = document.createElement("a");
    link.className = "read-more text-warning fw-bold text-decoration-none align-self-start";
    link.textContent = "Read Full Story →";
    link.href = article.url || "#";
    link.target = "_blank";
    link.rel = "noopener noreferrer";

    body.append(badge, title);
    if (metaParts.length > 0) {
        const meta = document.createElement("div");
        meta.className = "small text-light text-opacity-75 mb-2";
        meta.textContent = metaParts.join(" • ");
        body.appendChild(meta);
    }
    body.append(description, link);
    card.append(image, body);

    return card;
}

function createHorizontalCard(article, category, { compact = false } = {}) {
    const card = document.createElement("div");
    card.className = "card border-0 rounded-3 overflow-hidden shadow-sm bg-white h-100 w-100 horizontal-news-card";

    const row = document.createElement("div");
    row.className = "row g-0 h-100";

    const imgCol = document.createElement("div");
    imgCol.className = "col-12 col-sm-5 horizontal-img-col overflow-hidden";

    const image = document.createElement("img");
    image.className = "w-100 h-100 object-fit-cover d-block";
    attachArticleImage(image, article, category);
    imgCol.appendChild(image);

    const bodyCol = document.createElement("div");
    bodyCol.className = "col-12 col-sm-7 d-flex";

    const body = document.createElement("div");
    body.className = "card-body d-flex flex-column p-3";

    const badge = document.createElement("span");
    badge.className = "badge bg-danger mb-2 align-self-start";
    badge.textContent = article.source?.name || CATEGORY_LABELS[category] || "Pulse & Press";

    const title = document.createElement("h5");
    title.className = "card-title fs-6 fw-bold mb-2 line-clamp-2";
    title.textContent = article.title || "Untitled News";

    const formattedDate = formatDate(article.publishedAt);

    const description = document.createElement("p");
    description.className = "card-text small text-secondary mb-2 line-clamp-2";
    description.textContent = article.description || "Read the full article for more information.";

    const link = document.createElement("a");
    link.className = "read-more mt-auto pt-2 text-danger fw-bold small text-decoration-none align-self-start";
    link.textContent = compact ? "Read More →" : "Read Full Story →";
    link.href = article.url || "#";
    link.target = "_blank";
    link.rel = "noopener noreferrer";

    body.append(badge, title);
    if (formattedDate) {
        const meta = document.createElement("div");
        meta.className = "small text-muted mb-2";
        meta.textContent = formattedDate;
        body.appendChild(meta);
    }
    if (!compact) {
        body.appendChild(description);
    }
    body.appendChild(link);

    bodyCol.appendChild(body);
    row.append(imgCol, bodyCol);
    card.appendChild(row);
    return card;
}

function createVerticalCard(article, category) {
    const card = document.createElement("div");
    card.className = "card border-0 rounded-3 overflow-hidden shadow-sm bg-white h-100 news-card";

    const image = document.createElement("img");
    image.className = "card-img-top w-100 object-fit-cover";
    attachArticleImage(image, article, category);

    const body = document.createElement("div");
    body.className = "card-body d-flex flex-column p-4";

    const badge = document.createElement("span");
    badge.className = "badge bg-danger mb-2 align-self-start";
    badge.textContent = article.source?.name || CATEGORY_LABELS[category] || "Pulse & Press";

    const title = document.createElement("h5");
    title.className = "card-title fs-5 fw-bold mb-2 line-clamp-2";
    title.textContent = article.title || "Untitled News";

    const formattedDate = formatDate(article.publishedAt);

    const description = document.createElement("p");
    description.className = "card-text small text-secondary line-clamp-3";
    description.textContent = article.description || "Read the full article for more information.";

    const link = document.createElement("a");
    link.className = "read-more mt-auto pt-3 text-danger fw-bold text-decoration-none align-self-start";
    link.textContent = "Read Full Story →";
    link.href = article.url || "#";
    link.target = "_blank";
    link.rel = "noopener noreferrer";

    body.append(badge, title);
    if (formattedDate) {
        const meta = document.createElement("div");
        meta.className = "small text-muted mb-2";
        meta.textContent = formattedDate;
        body.appendChild(meta);
    }
    body.append(description, link);

    card.append(image, body);
    return card;
}

// ========================================
// SYMMETRICAL LAYOUT RENDERERS
// ========================================

function renderFeaturedSymmetrical(articles, container, category) {
    container.innerHTML = "";

    if (!articles || articles.length === 0) {
        container.innerHTML = `
            <div class="col-12">
                <div class="alert alert-warning mb-0">No featured articles found.</div>
            </div>
        `;
        return;
    }

    if (articles.length === 1) {
        const col = document.createElement("div");
        col.className = "col-12";
        col.appendChild(createHeroCard(articles[0], category));
        container.appendChild(col);
        return;
    }

    if (articles.length === 2) {
        articles.forEach(article => {
            const col = document.createElement("div");
            col.className = "col-12 col-md-6";
            col.appendChild(createVerticalCard(article, category));
            container.appendChild(col);
        });
        return;
    }

    // 3 featured articles: Left Hero Spotlight (7 cols) + Right 2 Stacked Horizontal Cards (5 cols)
    const heroCol = document.createElement("div");
    heroCol.className = "col-12 col-lg-7";
    heroCol.appendChild(createHeroCard(articles[0], category));

    const sideCol = document.createElement("div");
    sideCol.className = "col-12 col-lg-5 d-flex flex-column gap-4";

    articles.slice(1, 3).forEach(article => {
        const item = document.createElement("div");
        item.className = "flex-fill d-flex";
        item.appendChild(createHorizontalCard(article, category, { compact: true }));
        sideCol.appendChild(item);
    });

    container.append(heroCol, sideCol);
}

function renderSymmetricalGrid(articles, container, category) {
    container.innerHTML = "";

    if (!articles || articles.length === 0) {
        container.innerHTML = `
            <div class="col-12">
                <div class="alert alert-warning mb-0">
                    No news articles found.
                </div>
            </div>
        `;
        return;
    }

    // Choose symmetrical card combinations so every row is completely filled (zero orphan cards)
    const count = articles.length;
    let verticalCount = 0;

    if (count === 1) {
        const col = document.createElement("div");
        col.className = "col-12";
        col.appendChild(createHorizontalCard(articles[0], category));
        container.appendChild(col);
        return;
    } else if (count === 2 || count === 4) {
        verticalCount = 0; // 1x2 or 2x2 horizontal cards
    } else if (count === 3 || count === 6 || count === 9) {
        verticalCount = count; // 1x3, 2x3, or 3x3 vertical cards
    } else {
        // e.g., 5 -> 3 vertical + 2 horizontal; 7 -> 3 vertical + 4 horizontal; 8 -> 6 vertical + 2 horizontal; 10 -> 6 vertical + 4 horizontal
        verticalCount = count >= 8 ? 6 : 3;
    }

    articles.slice(0, verticalCount).forEach(article => {
        const col = document.createElement("div");
        col.className = "col-12 col-md-4";
        col.appendChild(createVerticalCard(article, category));
        container.appendChild(col);
    });

    articles.slice(verticalCount).forEach(article => {
        const col = document.createElement("div");
        col.className = "col-12 col-lg-6";
        col.appendChild(createHorizontalCard(article, category));
        container.appendChild(col);
    });
}

// ========================================
// LOAD PAGE NEWS (REAL GNEWS API)
// ========================================

async function fetchCategoryArticles(category) {
    const data = await fetchNewsJson({ category, country: "in", max: 10 });
    let articles = prioritizeRealPhotos(Array.isArray(data.articles) ? data.articles : []);

    // If regional filter returned fewer than 6 stories, supplement with English global stories of the same category
    if (articles.length < 6) {
        try {
            const globalData = await fetchNewsJson({ category, country: "", max: 10 });
            articles = mergeUniqueArticles(articles, globalData.articles || []);
        } catch (_) {
            // Keep primary regional results if supplementary global fetch fails
        }
    }

    return articles;
}

async function loadCategoryPage(category = pageCategory) {
    const featuredContainer = document.getElementById("featured-news");
    const newsContainer = document.getElementById("news-container");

    if (!featuredContainer && !newsContainer) {
        return;
    }

    const searchStatus = document.getElementById("search-status");
    if (searchStatus) {
        searchStatus.classList.add("d-none");
        searchStatus.innerHTML = "";
    }

    if (featuredContainer) {
        featuredContainer.innerHTML = `
            <div class="col-12 text-center py-4">
                <div class="spinner-border text-danger" role="status"></div>
            </div>
        `;
    }

    if (newsContainer) {
        newsContainer.innerHTML = `
            <div class="col-12 text-center py-4">
                <div class="spinner-border text-danger" role="status"></div>
                <p class="mt-2 mb-0">Loading live ${CATEGORY_LABELS[category] || ""} news...</p>
            </div>
        `;
    }

    try {
        const articles = await fetchCategoryArticles(category);

        if (articles.length === 0) {
            throw new Error("No articles returned for this category.");
        }

        if (featuredContainer) {
            renderFeaturedSymmetrical(articles.slice(0, 3), featuredContainer, category);
        }

        if (newsContainer) {
            const headlineArticles =
                featuredContainer && articles.length > 3 ? articles.slice(3) : articles;
            renderSymmetricalGrid(headlineArticles, newsContainer, category);
        }

        updateBreakingTicker(articles);
    } catch (error) {
        console.error("News API Error:", error);

        if (featuredContainer) {
            featuredContainer.innerHTML = "";
        }

        if (newsContainer) {
            const showManualKeyForm = error.message.includes("Missing GNEWS_API_KEY");
            newsContainer.innerHTML = `
                <div class="col-12">
                    <div class="alert alert-danger mb-0">
                        <div class="d-flex justify-content-between align-items-center flex-wrap gap-2">
                            <span>
                                <i class="bi bi-exclamation-triangle-fill me-2"></i>
                                <span id="newsErrorMessage"></span>
                            </span>
                            <button type="button" class="btn btn-sm btn-outline-danger" id="retryNewsBtn">
                                Retry
                            </button>
                        </div>
                        ${showManualKeyForm ? `
                        <form class="d-flex flex-wrap gap-2 mt-3" id="manualKeyForm">
                            <input type="password" class="form-control form-control-sm" id="manualApiKeyInput"
                                placeholder="Paste GNews API key to save locally in this browser" style="max-width: 340px;">
                            <button type="submit" class="btn btn-sm btn-danger">Save Key &amp; Load</button>
                        </form>
                        ` : ""}
                    </div>
                </div>
            `;
            const errMsgEl = document.getElementById("newsErrorMessage");
            if (errMsgEl) {
                errMsgEl.textContent = `Unable to load live ${CATEGORY_LABELS[category] || ""} news (${error.message}).`;
            }
            const retryBtn = document.getElementById("retryNewsBtn");
            if (retryBtn) {
                retryBtn.addEventListener("click", () => loadCategoryPage(category));
            }
            const manualKeyForm = document.getElementById("manualKeyForm");
            if (manualKeyForm) {
                manualKeyForm.addEventListener("submit", function (event) {
                    event.preventDefault();
                    const keyInput = document.getElementById("manualApiKeyInput");
                    const val = keyInput ? keyInput.value.trim() : "";
                    if (val) {
                        localStorage.setItem(STORAGE_KEY_NAME, val);
                        cachedApiKey = val;
                        loadCategoryPage(category);
                    }
                });
            }
        }
    }
}

// ========================================
// SEARCH NEWS
// ========================================

async function searchNews(query) {
    const newsContainer = document.getElementById("news-container");
    const trimmed = query.trim();

    if (!newsContainer) {
        if (trimmed) {
            window.location.href = `index.html?q=${encodeURIComponent(trimmed)}`;
        }
        return;
    }

    if (!trimmed) {
        loadCategoryPage(pageCategory);
        return;
    }

    const searchStatus = document.getElementById("search-status");
    if (searchStatus) {
        searchStatus.classList.remove("d-none");
        searchStatus.innerHTML = `
            <div class="alert alert-light border d-flex justify-content-between align-items-center flex-wrap gap-2">
                <span>Showing search results for: <strong></strong></span>
                <button type="button" class="btn btn-sm btn-outline-danger" id="clearSearchBtn">
                    Back to ${CATEGORY_LABELS[pageCategory] || "Latest"} News
                </button>
            </div>
        `;
        searchStatus.querySelector("strong").textContent = trimmed;
        const clearBtn = document.getElementById("clearSearchBtn");
        if (clearBtn) {
            clearBtn.addEventListener("click", function () {
                const input = document.getElementById("searchInput");
                if (input) input.value = "";
                loadCategoryPage(pageCategory);
            });
        }
    }

    newsContainer.innerHTML = `
        <div class="col-12 text-center py-4">
            <div class="spinner-border text-danger" role="status"></div>
            <p class="mt-2 mb-0">Searching live news...</p>
        </div>
    `;

    const headlinesSection = document.getElementById("top-headlines");
    if (headlinesSection) {
        headlinesSection.scrollIntoView({ behavior: "smooth" });
    }

    try {
        const searchQuery =
            pageCategory !== "general" && !trimmed.toLowerCase().includes(pageCategory)
                ? `${trimmed} ${pageCategory}`
                : trimmed;

        const data = await fetchNewsJson({ q: searchQuery, country: "in", max: 10 });
        const articles = prioritizeRealPhotos(Array.isArray(data.articles) ? data.articles : []);
        renderSymmetricalGrid(articles, newsContainer, pageCategory);
    } catch (error) {
        console.error("Search Error:", error);

        newsContainer.innerHTML = `
            <div class="col-12">
                <div class="alert alert-danger mb-0" id="searchErrorAlert"></div>
            </div>
        `;
        const searchErrEl = document.getElementById("searchErrorAlert");
        if (searchErrEl) {
            searchErrEl.textContent = `Unable to search live articles right now (${error.message}).`;
        }
    }
}

// ========================================
// SEARCH FORM EVENT
// ========================================

const searchForm = document.getElementById("searchForm");

if (searchForm) {
    searchForm.addEventListener("submit", function (event) {
        event.preventDefault();
        const searchInput = document.getElementById("searchInput");
        const query = searchInput ? searchInput.value.trim() : "";
        searchNews(query);
    });
}

// ========================================
// CONTACT FORM HANDLER
// ========================================

const contactForm = document.getElementById("contactForm");

if (contactForm) {
    contactForm.addEventListener("submit", function (event) {
        event.preventDefault();

        if (!contactForm.checkValidity()) {
            contactForm.classList.add("was-validated");
            return;
        }

        const nameInput = document.getElementById("contactName");
        const deskInput = document.getElementById("contactSubject");
        const feedbackBox = document.getElementById("contactFeedback");

        if (feedbackBox) {
            const sender = nameInput ? nameInput.value.trim() : "Reader";
            const desk = deskInput ? deskInput.value : "Editorial Desk";

            feedbackBox.classList.remove("d-none");
            feedbackBox.innerHTML = `
                <div class="alert alert-success alert-dismissible fade show mb-0" role="alert">
                    <i class="bi bi-check-circle-fill me-2"></i>
                    Thank you, <strong></strong>! Your message to the <strong></strong> has been received. Our team will get back to you shortly.
                    <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
                </div>
            `;
            const strongTags = feedbackBox.querySelectorAll("strong");
            strongTags[0].textContent = sender;
            strongTags[1].textContent = desk;
        }

        contactForm.reset();
        contactForm.classList.remove("was-validated");
    });
}

// ========================================
// INITIALIZE WEBSITE
// ========================================

const initialParams = new URLSearchParams(window.location.search);
const initialQuery = initialParams.get("q");

if (document.getElementById("featured-news") || document.getElementById("news-container")) {
    if (initialQuery && initialQuery.trim()) {
        const searchInput = document.getElementById("searchInput");
        if (searchInput) {
            searchInput.value = initialQuery.trim();
        }
        loadCategoryPage(pageCategory).then(() => searchNews(initialQuery.trim()));
    } else {
        loadCategoryPage(pageCategory);
    }
}
