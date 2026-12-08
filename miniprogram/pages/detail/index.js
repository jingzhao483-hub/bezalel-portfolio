const app = getApp();

Page({
  data: {
    work: null,
    items: [],
    current: 0,
    loading: true
  },
  onLoad(query) {
    const id = decodeURIComponent(query.id || '');
    const list = app.globalData.works || [];
    const localFound = list.find((item) => item.id === id);
    if (localFound) {
      this.applyWork(localFound);
      return;
    }
    app
      .request('mp/work/' + encodeURIComponent(id))
      .then((res) => {
        if (res && res.work) this.applyWork(res.work);
        else this.setData({ loading: false });
      })
      .catch(() => {
        const fb = app.getFallbackWorks().find((item) => item.id === id) || null;
        if (fb) this.applyWork(fb);
        else this.setData({ loading: false });
      });
  },
  applyWork(work) {
    const rawItems =
      work && Array.isArray(work.items) && work.items.length
        ? work.items
        : work
          ? [{ mediaUrl: work.mediaUrl || work.coverUrl, coverUrl: work.coverUrl, type: work.type || 'image/jpeg' }]
          : [];
    const items = rawItems.map((it) => ({
      mediaUrl: it.mediaUrl || it.url || it.coverUrl || '',
      coverUrl: it.coverUrl || it.cover || '',
      isVideo: Boolean(it.type && it.type.indexOf('video/') === 0)
    }));
    this.setData({ work, items, current: 0, loading: false });
    if (work && work.title) {
      wx.setNavigationBarTitle({ title: work.title });
    }
  },
  onSwiperChange(e) {
    this.setData({ current: e.detail.current });
  },
  copyWebLink() {
    const w = this.data.work;
    const url = (w && w.shareWebUrl) || app.getApiBase();
    wx.setClipboardData({
      data: url,
      success() {
        wx.showToast({ title: '网页链接已复制', icon: 'success' });
      }
    });
  },
  onShareAppMessage() {
    const w = this.data.work;
    return {
      title: w ? ('Bezalel 展映 · ' + w.title) : 'Bezalel 影像工作室',
      path: w ? ('/pages/detail/index?id=' + encodeURIComponent(w.publicId || w.id)) : '/pages/studio/index',
      imageUrl: (w && w.coverUrl) || ''
    };
  }
});
