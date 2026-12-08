const app = getApp();

Page({
  data: {
    showSplash: true,
    homeFeed: '推荐',
    authenticated: false,
    user: null,
    heroWork: null,
    recentWorks: [],
    curatedWorks: [],
    projects: []
  },
  onLoad(query) {
    setTimeout(() => this.setData({ showSplash: false }), 2200);
    if (query && query.quick) {
      app
        .request('mp/code-login', { method: 'POST', data: { code: query.quick } })
        .then((res) => {
          app.globalData.token = res.token;
          try { wx.setStorageSync('bezalel_mp_token', res.token); } catch (e) {}
          wx.showToast({ title: '已同步工作室', icon: 'success' });
          this.loadHome();
        })
        .catch(() => this.loadHome());
    } else {
      this.loadHome();
    }
  },
  dismissSplash() {
    this.setData({ showSplash: false });
  },
  onShow() {
    this.loadHome();
  },
  onPullDownRefresh() {
    this.loadHome().finally(() => wx.stopPullDownRefresh());
  },
  loadHome() {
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
        const curated = list.some((w) => w.published) ? list.filter((w) => w.published) : list;
        this.setData({
          authenticated: Boolean(res.authenticated),
          user: res.user,
          heroWork: list[0] || null,
          recentWorks: list.slice(1, 5),
          curatedWorks: curated,
          projects: (res.projects || []).slice(0, 2)
        });
      })
      .catch(() => {
        const fb = app.getFallbackWorks();
        app.globalData.works = fb;
        this.setData({
          heroWork: fb[0] || null,
          recentWorks: fb.slice(1, 5),
          curatedWorks: fb,
          projects: []
        });
      });
  },
  switchFeed(e) {
    this.setData({ homeFeed: e.currentTarget.dataset.feed });
  },
  goWorks() {
    wx.switchTab({ url: '/pages/studio/index' });
  },
  goMine() {
    wx.switchTab({ url: '/pages/mine/index' });
  },
  openWork(e) {
    wx.navigateTo({ url: '/pages/detail/index?id=' + encodeURIComponent(e.currentTarget.dataset.id) });
  },
  onShareAppMessage() {
    return {
      title: (this.data.user ? this.data.user.name : 'Bezalel 影像工作室') + ' · 个人作品展映',
      path: '/pages/home/index'
    };
  }
});
