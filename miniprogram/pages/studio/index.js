const app = getApp();

Page({
  data: {
    authenticated: false,
    user: null,
    filter: '全部',
    keyword: '',
    categories: ['全部', '短片', '摄影', '系列'],
    works: [],
    heroWork: null,
    gridWorks: [],
    projects: [],
    loading: false
  },
  onLoad(query) {
    if (query && query.quick) {
      app
        .request('mp/code-login', { method: 'POST', data: { code: query.quick } })
        .then((res) => {
          app.globalData.token = res.token;
          try { wx.setStorageSync('bezalel_mp_token', res.token); } catch (e) {}
          wx.showToast({ title: '已同步工作室', icon: 'success' });
          this.loadStudio();
        })
        .catch(() => this.loadStudio());
    } else {
      this.loadStudio();
    }
  },
  onShow() {
    this.loadStudio();
  },
  onPullDownRefresh() {
    this.loadStudio().finally(() => wx.stopPullDownRefresh());
  },
  computeVisible(works, filter, keyword) {
    const q = (keyword || '').trim().toLowerCase();
    const list = works.filter((w) => {
      const matchCat = filter === '全部' || w.category === filter;
      const matchQ =
        !q ||
        (w.title || '').toLowerCase().indexOf(q) >= 0 ||
        (w.role || '').toLowerCase().indexOf(q) >= 0 ||
        (w.description || '').toLowerCase().indexOf(q) >= 0;
      return matchCat && matchQ;
    });
    return {
      heroWork: list.length > 0 ? list[0] : null,
      gridWorks: list.length > 1 ? list.slice(1) : []
    };
  },
  loadStudio() {
    this.setData({ loading: true });
    return app
      .request('mp/bootstrap')
      .then((res) => {
        const list =
          res.authenticated || (res.works && res.works.length)
            ? res.works
            : app.getFallbackWorks();
        app.globalData.user = res.user;
        app.globalData.works = list;
        app.globalData.projects = res.projects || [];
        const view = this.computeVisible(list, this.data.filter, this.data.keyword);
        this.setData({
          authenticated: Boolean(res.authenticated),
          user: res.user,
          works: list,
          heroWork: view.heroWork,
          gridWorks: view.gridWorks,
          projects: res.projects || [],
          loading: false
        });
      })
      .catch(() => {
        const fallback = app.getFallbackWorks();
        app.globalData.works = fallback;
        const view = this.computeVisible(fallback, this.data.filter, this.data.keyword);
        this.setData({
          works: fallback,
          heroWork: view.heroWork,
          gridWorks: view.gridWorks,
          loading: false
        });
      });
  },
  switchFilter(e) {
    const filter = e.currentTarget.dataset.cat;
    const view = this.computeVisible(this.data.works, filter, this.data.keyword);
    this.setData({ filter, heroWork: view.heroWork, gridWorks: view.gridWorks });
  },
  onSearchInput(e) {
    const keyword = e.detail.value;
    const view = this.computeVisible(this.data.works, this.data.filter, keyword);
    this.setData({ keyword, heroWork: view.heroWork, gridWorks: view.gridWorks });
  },
  goMine() {
    wx.switchTab({ url: '/pages/mine/index' });
  },
  openWork(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/detail/index?id=' + encodeURIComponent(id) });
  },
  onShareAppMessage() {
    return {
      title: (this.data.user ? this.data.user.name : 'Bezalel 影像工作室') + ' · 个人作品集',
      path: '/pages/studio/index'
    };
  }
});
