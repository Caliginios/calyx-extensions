const mangayomiSources = [{
  "name": "Asura Scans",
  "lang": "en",
  "baseUrl": "https://asurascans.com",
  "apiUrl": "https://api.asurascans.com",
  "itemType": 0,
  "isNsfw": false
}];

const USER_AGENT = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15";

const CHALLENGE_RE = /cf-chl-|cf-turnstile|<title>\s*Just a moment|id="challenge-(?:running|form|error-text)"/i;

const utf8Fix = body => {
    if (!/[\x80-\xff]/.test(body) || /[^\x00-\xff]/.test(body)) return body;
    try { return decodeURIComponent(body.replace(/[%\x80-\xff]/g, c => "%" + c.charCodeAt(0).toString(16).padStart(2, "0"))); }
    catch (_) { return body; }
};

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", "#39": "'" };
const htmlToText = html => String(html || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>\s*/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e) => {
        if (e[0] === "#") {
            const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
            return Number.isFinite(code) ? String.fromCharCode(code) : m;
        }
        return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim();

class DefaultExtension extends MProvider {
    get supportsLatest() { return true; }

    get client() { return this._client || (this._client = new Client()); }

    getHeaders(url) {
        return { "User-Agent": USER_AGENT, Referer: this.source.baseUrl + "/" };
    }

    apiHeaders() {
        return { ...this.getHeaders(), Accept: "application/json", Origin: this.source.baseUrl };
    }

    async api(path) {
        const url = this.source.apiUrl + path;
        let body = null, status = 0;
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                const res = await this.client.get(url, this.apiHeaders());
                status = res.statusCode;
                if (status >= 200 && status < 300) { body = res.body; break; }
                if (attempt === 0) await new Promise(r => setTimeout(r, 1000));
            } catch (_) { }
            if (attempt === 0) await new Promise(r => setTimeout(r, 1000));
        }
        if (body === null || CHALLENGE_RE.test(body)) {
            throw new Error("Could not reach Asura Scans. Open the site in WebView once, then retry.");
        }
        try { return JSON.parse(utf8Fix(body)); }
        catch { throw new Error("Asura Scans returned an unexpected response."); }
    }

    card(s) {
        const link = s.public_url || (s.slug ? "/comics/" + s.slug : "");
        return { name: String(s.title || "").trim(), link, imageUrl: s.cover || s.cover_url || "" };
    }

    async listing(qs, page) {
        const p = Math.max(1, Number(page) || 1);
        const res = await this.api("/api/series?" + qs + "&limit=20&offset=" + ((p - 1) * 20));
        const seen = new Set();
        const list = [];
        for (const s of res?.data || []) {
            const c = this.card(s);
            if (!c.name || !c.link || seen.has(c.link)) continue;
            seen.add(c.link);
            list.push(c);
        }
        const meta = res?.meta || {};
        const total = Number(meta.total);
        const hasNextPage = list.length > 0 && (meta.has_more === true ||
            (meta.has_more === undefined && Number.isFinite(total) && total > 0 && p * 20 < total));
        return { list, hasNextPage };
    }

    getPopular(page) {
        return this.listing("sort=popular&order=desc", page);
    }

    getLatestUpdates(page) {
        return this.listing("sort=latest&order=desc", page);
    }

    search(query, page, filters) {
        const parts = [];
        const add = (k, v) => parts.push(k + "=" + encodeURIComponent(v));
        const q = String(query || "").trim().slice(0, 100);
        if (q) add("search", q);
        const list = Array.isArray(filters) ? filters : [];
        const sort = list.find(f => f.type === "sort");
        const idx = sort?.state?.index ?? 0;
        add("sort", sort?.values?.[idx]?.value ?? "popular");
        add("order", sort?.state?.ascending ? "asc" : "desc");
        const status = list.find(f => f.type === "status");
        if (status && status.state !== "all") add("status", status.state);
        const type = list.find(f => f.type === "type");
        if (type && type.state !== "all") add("type", type.state);
        const genres = list.find(f => f.type === "genres");
        if (genres && genres.state.length) add("genres=" + genres.state.filter(g => g.state).map(g => g.value).filter(Boolean).map(encodeURIComponent).join(","));
        return this.listing(parts.join("&"), page);
    }

    getSourcePreferences() {
        return [{
            key: "show_locked",
            checkBoxPreference: {
                title: "Show locked chapters",
                summary: "List early-access / premium chapters (marked with a lock). They cannot be read until they unlock.",
                value: false
            }
        }];
    }

    async getDetail(link) {
        const m = /\/comics\/([^\/?#]+)/.exec(String(link || ""));
        if (!m) throw new Error("Bad Asura Scans series URL.");
        const key = m[1];
        const detail = await this.api("/api/series/" + encodeURIComponent(key));
        const s = detail?.data || detail;
        if (!s?.title) throw new Error("Could not find this series on Asura Scans.");

        const chRes = await this.api("/api/series/" + encodeURIComponent(key) + "/chapters?limit=1000&offset=0");
        const chapters = [];
        for (const ch of (chRes?.data || [])) {
            if (ch?.number === undefined || ch?.number === null) continue;
            const title = String(ch.title || "").trim();
            const date = Date.parse(ch.published_at || ch.created_at || "");
            chapters.push({
                name: "Chapter " + ch.number + (title ? " - " + title : ""),
                url: "/comics/" + key + "/chapter/" + ch.number,
                dateUpload: Number.isFinite(date) ? String(date) : null,
                scanlator: null
            });
        }

        let description = htmlToText(s.description);
        const alt = String(s.alternative_titles || (Array.isArray(s.alt_titles) ? s.alt_titles.join(" • ") : "")).trim();
        if (alt) description += (description ? "\n\n" : "") + "Alternative titles: " + alt;

        const genre = (s.genres || []).map(g => g?.name || g).filter(Boolean);
        if (s.type) genre.push(s.type.charAt(0).toUpperCase() + s.type.slice(1));

        return {
            name: String(s.title).trim(),
            link: s.public_url || "/comics/" + key,
            imageUrl: s.cover || s.cover_url || "",
            description,
            author: String(s.author || "").trim(),
            artist: String(s.artist || "").trim(),
            genre,
            status: 5,
            chapters
        };
    }

    async getPageList(url) {
        const m = /\/comics\/([^\/?#]+)\/chapter\/([^\/?#]+)/.exec(String(url || ""));
        if (!m) throw new Error("Bad Asura Scans chapter URL.");
        const res = await this.api("/api/series/" + encodeURIComponent(m[1]) + "/chapters/" + encodeURIComponent(m[2]));
        const data = res?.data || {};
        const pages = (data.chapter?.pages || [])
            .map(p => (typeof p === "string" ? p : p?.url) || "")
            .filter(Boolean)
            .map(u => /^https?:/i.test(u) ? u : u.startsWith("//") ? "https:" + u : this.source.baseUrl + (u.startsWith("/") ? "" : "/") + u);
        if (!pages.length) {
            if (data.is_locked || data.chapter?.is_premium) {
                const t = Date.parse(data.unlock_time || data.chapter?.early_access_until || "");
                const when = Number.isFinite(t) ? ` It unlocks around ${new Date(t).toISOString().replace("T", " ").slice(0, 16)} UTC.` : "";
                throw new Error("This chapter is early access / premium on Asura Scans." + when);
            }
            throw new Error("No pages found for this chapter.");
        }
        const headers = this.getHeaders(this.source.baseUrl + url);
        return pages.map(u => ({ url: u, headers }));
    }
}
