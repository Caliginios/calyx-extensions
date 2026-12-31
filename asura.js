const mangayomiSources = [{
  "name": "Asura Scans",
  "lang": "en",
  "baseUrl": "https://asuracomic.net",
  "apiUrl": "https://asuracomic.net",
  "itemType": 0,
  "isNsfw": false
}];

class DefaultExtension extends MProvider {
  constructor() {
    super();
    this.client = new Client();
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

  async _fetchGrid(url) {
    const res = await this.client.get(url, this.getHeaders(url));
    const doc = new Document(res.body);

    const cards = doc.select("div.grid a[href*='series/']");
    const list = [];
    const seen = {};

    for (const a of cards) {
      const href = a.attr("href") || "";
      const fullLink = this._absUrl(href.startsWith("/") ? href : "/" + href);
      if (seen[fullLink]) continue;

      const img = a.selectFirst("img");
      const titleEl = a.selectFirst("span.block.font-bold, span.font-bold, h3");
      const name = (titleEl ? titleEl.text : (img ? img.attr("alt") : "") || "").trim();
      const imageUrl = img ? (img.attr("src") || "") : "";

      if (name && fullLink) {
        seen[fullLink] = true;
        list.push({ name, imageUrl, link: fullLink });
      }
    }

    const nextBtn = doc.selectFirst("a:contains(Next), a[href*='page=']:last-of-type");
    const hasNextPage = nextBtn !== null && list.length > 0 && !(nextBtn.attr("class") || "").includes("pointer-events-none");
    return { list, hasNextPage };
  }

  async getPopular(page) {
    return this._fetchGrid(`${this.source.baseUrl}/series?page=${page}&order=popular`);
  }

  async getLatestUpdates(page) {
    return this._fetchGrid(`${this.source.baseUrl}/series?page=${page}&order=update`);
  }

  async search(query, page, filters) {
    const q = encodeURIComponent((query || "").trim());
    return this._fetchGrid(`${this.source.baseUrl}/series?page=${page}&name=${q}`);
  }

  async getDetail(link) {
    const url = this._absUrl(link);
    const res = await this.client.get(url, this.getHeaders(url));
    const doc = new Document(res.body);

    const titleEl = doc.selectFirst("span.text-xl.font-bold, h1");
    const name = titleEl ? titleEl.text.trim() : "";

    const coverEl = doc.selectFirst("img[alt='poster'], div.col-span-full img, div.relative img");
    const imageUrl = coverEl ? this._absUrl(coverEl.attr("src") || "") : "";

    const descEl = doc.selectFirst("span.font-medium.text-sm.text-\\[\\#A2A2A2\\], div.col-span-12 p, meta[name='description']");
    const description = descEl ? (descEl.attr("content") || descEl.text || "").trim() : "";

    let author = "";
    const metaBlocks = doc.select("div.grid div");
    for (const block of metaBlocks) {
      const txt = (block.text || "").trim();
      if (txt.startsWith("Author") && !author) {
        author = txt.replace(/^Author\s*/i, "").trim();
      }
    }

    const genre = doc.select("button.bg-\\[\\#343434\\], a[href*='genres=']")
      .map(el => (el.text || "").trim())
      .filter(g => g.length > 0 && g.length < 32);

    const chapters = [];
    const seenCh = {};
    for (const a of doc.select("div.overflow-y-auto a[href*='/chapter/'], a[href*='/chapter/']")) {
      const href = a.attr("href") || "";
      if (!href.includes("/chapter/")) continue;
      const fullUrl = this._absUrl(href.startsWith("/") ? href : "/" + href);
      if (seenCh[fullUrl]) continue;
      seenCh[fullUrl] = true;

      const h3s = a.select("h3");
      const chName = (h3s.length > 0 ? h3s[0].text : a.text || "").trim();
      const dateText = h3s.length > 1 ? h3s[h3s.length - 1].text.trim() : "";
      const dateMs = Date.parse(dateText.replace(/(\d+)(st|nd|rd|th)/i, "$1"));

      if (chName) {
        chapters.push({
          name: chName,
          url: fullUrl,
          dateUpload: isNaN(dateMs) ? undefined : String(dateMs)
        });
      }
    }

    return {
      name,
      imageUrl,
      description,
      author,
      genre: Array.from(new Set(genre)),
      chapters
    };
  }

  async getPageList(chapterUrl) {
    const url = this._absUrl(chapterUrl);
    const res = await this.client.get(url, this.getHeaders(url));
    const body = res.body;
    const pages = [];

    // 1. Primary: Extract ordered pages from Next.js flight payload
    const regex = /\\"order\\":\s*(\d+),\s*\\"url\\":\s*\\"(https?:\/\/[^\\"]+)\\"/g;
    const extracted = [];
    let match;
    while ((match = regex.exec(body)) !== null) {
      extracted.push({ order: Number(match[1]), url: match[2] });
    }

    if (extracted.length > 0) {
      extracted.sort((a, b) => a.order - b.order);
      return extracted.map(p => p.url);
    }

    // 2. Fallback: Direct <img> tags on the page
    const doc = new Document(body);
    for (const img of doc.select("img[alt*='chapter page'], img[src*='gg.asuracomic.net/storage/media/']")) {
      const src = img.attr("src") || "";
      if (src && !pages.includes(src)) {
        pages.push(src);
      }
    }
    return pages;
  }

  getSourcePreferences() {
    return [];
  }
}
