const mangayomiSources = [{
  "name": "Comix",
  "lang": "en",
  "baseUrl": "https://comix.li",
  "apiUrl": "http://127.0.0.1:8000",
  "itemType": 0,
  "isNsfw": false
}];

class DefaultExtension extends MProvider {
  constructor() {
    super();
    this.client = new Client();
  }

  _proxyImg(url) {
    if (!url) return "";
    if (url.startsWith("http")) return url;
    return this.source.apiUrl + (url.startsWith("/") ? url : "/" + url);
  }

  async _fetchHome(section) {
    const res = await this.client.get(`${this.source.apiUrl}/api/manga/home?sfw=true`);
    const json = JSON.parse(res.body);
    const items = json[section] || [];

    return {
      list: items.map(m => ({
        name: m.title || "Untitled",
        imageUrl: this._proxyImg(m.cover || m.img),
        link: String(m.id || m.slug)
      })),
      hasNextPage: false
    };
  }

  async getPopular(page) {
    if (page === 1) return this._fetchHome("popular");
    return this.search("", page, []);
  }

  async getLatestUpdates(page) {
    if (page === 1) return this._fetchHome("latest");
    return this.search("", page, []);
  }

  async search(query, page, filters) {
    const q = encodeURIComponent((query || "").trim());
    const url = `${this.source.apiUrl}/api/manga/search?q=${q}&page=${page}&sfw=true`;
    const res = await this.client.get(url);
    const json = JSON.parse(res.body);
    const items = json.results || [];
    const pag = json.pagination || {};

    return {
      list: items.map(m => ({
        name: m.title || "Untitled",
        imageUrl: this._proxyImg(m.img || m.cover),
        link: String(m.id || m.slug)
      })),
      hasNextPage: Number(pag.current_page || page) < Number(pag.last_page || page)
    };
  }

  async getDetail(link) {
    const id = encodeURIComponent(link);
    const metaRes = await this.client.get(`${this.source.apiUrl}/api/manga/${id}?sfw=true`);
    const meta = JSON.parse(metaRes.body);

    const chRes = await this.client.get(`${this.source.apiUrl}/api/manga/${id}/chapters?page=1&limit=500`);
    const chJson = JSON.parse(chRes.body);
    const rawChapters = chJson.chapters || chJson.results || [];

    const chapters = rawChapters.map(ch => {
      const dateMs = Date.parse(ch.created_at || ch.updated_at || "");
      return {
        name: ch.title ? `Ch.${ch.number} - ${ch.title}` : `Chapter ${ch.number}`,
        url: String(ch.id || ch.chapter_id),
        dateUpload: isNaN(dateMs) ? undefined : String(dateMs)
      };
    });

    return {
      name: meta.title || "",
      imageUrl: this._proxyImg(meta.cover || meta.img || ""),
      description: meta.description || meta.synopsis || "",
      author: Array.isArray(meta.authors) ? meta.authors.join(", ") : (meta.author || ""),
      genre: Array.isArray(meta.genres) ? meta.genres : [],
      chapters
    };
  }

  async getPageList(chapterUrl) {
    const res = await this.client.get(
      `${this.source.apiUrl}/api/manga/read?chapterId=${encodeURIComponent(chapterUrl)}`
    );
    const json = JSON.parse(res.body);
    const images = json.images || [];
    return images.map(img => this._proxyImg(typeof img === "string" ? img : img.url));
  }

  getSourcePreferences() {
    return [];
  }
}
