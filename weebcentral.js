const mangayomiSources = [{
  "name": "Weeb Central",
  "lang": "en",
  "baseUrl": "https://weebcentral.com",
  "apiUrl": "https://weebcentral.com",
  "itemType": 0,
  "isNsfw": false
}];

class DefaultExtension extends MProvider {
  constructor() {
    super();
    this.client = new Client();
    this.limit = 32;
  }

  getHeaders(url) {
    return {
      "Referer": this.source.baseUrl + "/",
      "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15"
    };
  }

  _absUrl(path) {
    if (!path) return "";
    if (path.startsWith("http")) return path;
    return this.source.baseUrl + (path.startsWith("/") ? path : "/" + path);
  }

  async _fetchSearch(params, page) {
    const offset = Math.max(0, (page - 1) * this.limit);
    const url = `${this.source.baseUrl}/search/data?limit=${this.limit}&offset=${offset}&display_mode=Full+Display${params}`;
    const res = await this.client.get(url, this.getHeaders(url));
    const doc = new Document(res.body);

    const articles = doc.select("article.bg-base-300, article.bg-base-100, article");
    const list = [];

    for (const el of articles) {
      const a = el.selectFirst("a[href*='/series/']");
      if (!a) continue;
      const href = a.attr("href") || "";
      const img = el.selectFirst("img");
      const titleEl = el.selectFirst("a.link-hover, div.text-ellipsis a, section a");
      const name = (titleEl ? titleEl.text : a.text || "").trim();
      const imageUrl = img ? (img.attr("src") || img.attr("data-src") || "") : "";

      if (href && name) {
        list.push({
          name,
          imageUrl: this._absUrl(imageUrl),
          link: this._absUrl(href)
        });
      }
    }

    const hasNextPage = doc.selectFirst("button[hx-get*='offset='], a[href*='offset=']") !== null || list.length >= this.limit;
    return { list, hasNextPage };
  }

  async getPopular(page) {
    return this._fetchSearch("&sort=Popularity&order=Descending&official=Any&anime=Any&adult=False", page);
  }

  async getLatestUpdates(page) {
    return this._fetchSearch("&sort=Latest+Updates&order=Descending&official=Any&anime=Any&adult=False", page);
  }

  async search(query, page, filters) {
    const q = encodeURIComponent((query || "").trim());
    return this._fetchSearch(`&text=${q}&sort=Best+Match&order=Descending&adult=False`, page);
  }

  async getDetail(link) {
    const url = this._absUrl(link);
    const res = await this.client.get(url, this.getHeaders(url));
    const doc = new Document(res.body);

    const titleEl = doc.selectFirst("h1");
    const name = titleEl ? titleEl.text.trim() : "";

    const coverEl = doc.selectFirst("picture img, section img");
    const imageUrl = coverEl ? this._absUrl(coverEl.attr("src") || coverEl.attr("data-src") || "") : "";

    const descEl = doc.selectFirst("section p.whitespace-pre-line, li strong:contains(Description) + p, p.whitespace-pre-wrap");
    const description = descEl ? descEl.text.trim() : "";

    const authors = doc.select("a[href*='author=']").map(a => a.text.trim()).filter(Boolean);
    const genre = doc.select("a[href*='included_tag=']").map(a => a.text.trim()).filter(Boolean);

    const seriesIdMatch = url.match(/\/series\/([^\/?#]+)/);
    const chapters = [];

    if (seriesIdMatch) {
      const chUrl = `${this.source.baseUrl}/series/${seriesIdMatch[1]}/full-chapter-list`;
      const chRes = await this.client.get(chUrl, this.getHeaders(chUrl));
      const chDoc = new Document(chRes.body);
      const links = chDoc.select("a[href*='/chapters/']");

      for (const a of links) {
        const href = a.attr("href");
        const nameEl = a.selectFirst("span.grow span, span.flex span, span");
        const timeEl = a.selectFirst("time");
        const chName = (nameEl ? nameEl.text : a.text || "").trim();
        const dateStr = timeEl ? (timeEl.attr("datetime") || "") : "";
        const dateMs = Date.parse(dateStr);

        if (href && chName) {
          chapters.push({
            name: chName,
            url: this._absUrl(href),
            dateUpload: isNaN(dateMs) ? undefined : String(dateMs)
          });
        }
      }
    }

    return {
      name,
      imageUrl,
      description,
      author: Array.from(new Set(authors)).join(", "),
      genre: Array.from(new Set(genre)),
      chapters
    };
  }

  async getPageList(chapterUrl) {
    const base = this._absUrl(chapterUrl).replace(/\/$/, "");
    const url = `${base}/images?is_prev=False&current_page=1&reading_style=long_strip`;
    const res = await this.client.get(url, this.getHeaders(url));
    const doc = new Document(res.body);

    const pages = [];
    for (const img of doc.select("img[src]")) {
      const src = img.attr("src") || "";
      if (src && !src.includes("brand") && !src.includes("logo")) {
        pages.push(this._absUrl(src));
      }
    }
    return pages;
  }

  getSourcePreferences() {
    return [];
  }
}
