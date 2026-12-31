const mangayomiSources = [{
  "name": "MangaDex",
  "lang": "en",
  "baseUrl": "https://mangadex.org",
  "apiUrl": "https://api.mangadex.org",
  "itemType": 0,
  "isNsfw": false
}];

class DefaultExtension extends MProvider {
  constructor() {
    super();
    this.client = new Client();
    this.limit = 24;
  }

  getHeaders(url) {
    return {
      "User-Agent": "Calyx/1.0",
      "Referer": this.source.baseUrl + "/"
    };
  }

  _pickTitle(titleObj, altTitles) {
    if (titleObj) {
      if (titleObj.en) return titleObj.en;
      const firstKey = Object.keys(titleObj)[0];
      if (firstKey && titleObj[firstKey]) return titleObj[firstKey];
    }
    if (Array.isArray(altTitles)) {
      for (const alt of altTitles) {
        if (alt && alt.en) return alt.en;
      }
    }
    return "Untitled";
  }

  _buildCoverUrl(manga) {
    const rels = manga.relationships || [];
    for (const r of rels) {
      if (r.type === "cover_art" && r.attributes && r.attributes.fileName) {
        return `https://uploads.mangadex.org/covers/${manga.id}/${r.attributes.fileName}.256.jpg`;
      }
    }
    return "";
  }

  async _fetchList(extraQuery, page) {
    const offset = Math.max(0, (page - 1) * this.limit);
    const url =
      `${this.source.apiUrl}/manga?limit=${this.limit}&offset=${offset}` +
      `&includes[]=cover_art&contentRating[]=safe&contentRating[]=suggestive` +
      `&availableTranslatedLanguage[]=en&hasAvailableChapters=true${extraQuery}`;

    const res = await this.client.get(url, this.getHeaders(url));
    const json = JSON.parse(res.body);
    const items = json.data || [];

    const list = items.map(m => ({
      name: this._pickTitle(m.attributes.title, m.attributes.altTitles),
      imageUrl: this._buildCoverUrl(m),
      link: m.id
    }));

    const total = Number(json.total || 0);
    return {
      list,
      hasNextPage: offset + items.length < total && offset + this.limit < 10000
    };
  }

  async getPopular(page) {
    return this._fetchList("&order[followedCount]=desc", page);
  }

  async getLatestUpdates(page) {
    return this._fetchList("&order[latestUploadedChapter]=desc", page);
  }

  async search(query, page, filters) {
    const q = encodeURIComponent((query || "").trim());
    return this._fetchList(`&title=${q}&order[relevance]=desc`, page);
  }

  async getDetail(link) {
    const mangaId = link.replace(/^.*\//, "");
    const metaUrl = `${this.source.apiUrl}/manga/${mangaId}?includes[]=author&includes[]=artist&includes[]=cover_art`;
    const metaRes = await this.client.get(metaUrl, this.getHeaders(metaUrl));
    const manga = JSON.parse(metaRes.body).data;
    const attr = manga.attributes || {};

    const authors = (manga.relationships || [])
      .filter(r => (r.type === "author" || r.type === "artist") && r.attributes && r.attributes.name)
      .map(r => r.attributes.name);

    const uniqueAuthors = Array.from(new Set(authors)).join(", ");
    const genre = (attr.tags || [])
      .map(t => t.attributes && t.attributes.name && t.attributes.name.en)
      .filter(Boolean);

    const descObj = attr.description || {};
    const description = descObj.en || descObj[Object.keys(descObj)[0]] || "";

    // Fetch up to 2,500 chapters (5 requests max)
    const chapters = [];
    const pageSize = 500;
    let offset = 0;
    let total = 1;

    for (let i = 0; i < 5 && offset < total; i++) {
      const feedUrl =
        `${this.source.apiUrl}/manga/${mangaId}/feed?translatedLanguage[]=en` +
        `&limit=${pageSize}&offset=${offset}` +
        `&order[volume]=desc&order[chapter]=desc` +
        `&includeExternalUrl=0&includeEmptyPages=0&includes[]=scanlation_group`;

      const feedRes = await this.client.get(feedUrl, this.getHeaders(feedUrl));
      const feed = JSON.parse(feedRes.body);
      total = Number(feed.total || 0);
      const batch = feed.data || [];
      if (batch.length === 0) break;

      for (const ch of batch) {
        const ca = ch.attributes || {};
        const volPart = ca.volume ? `Vol.${ca.volume} ` : "";
        const chPart = ca.chapter ? `Ch.${ca.chapter}` : "Oneshot";
        const titlePart = ca.title ? ` - ${ca.title}` : "";
        const group = (ch.relationships || []).find(r => r.type === "scanlation_group");
        const groupPart = group && group.attributes ? ` [${group.attributes.name}]` : "";
        const dateMs = Date.parse(ca.publishAt || ca.createdAt || "");

        chapters.push({
          name: `${volPart}${chPart}${titlePart}${groupPart}`.trim(),
          url: ch.id,
          dateUpload: isNaN(dateMs) ? undefined : String(dateMs)
        });
      }
      offset += batch.length;
    }

    const name = this._pickTitle(attr.title, attr.altTitles);
    const imageUrl = this._buildCoverUrl(manga);
    return { name, imageUrl, description, author: uniqueAuthors, genre, chapters };
  }

  async getPageList(chapterUrl) {
    const chapterId = chapterUrl.replace(/^.*\//, "");
    const url = `${this.source.apiUrl}/at-home/server/${chapterId}`;
    const res = await this.client.get(url, this.getHeaders(url));
    const json = JSON.parse(res.body);

    const base = json.baseUrl;
    const hash = json.chapter && json.chapter.hash;
    const files = (json.chapter && json.chapter.data) || [];

    return files.map(file => `${base}/data/${hash}/${file}`);
  }

  getSourcePreferences() {
    return [];
  }
}
