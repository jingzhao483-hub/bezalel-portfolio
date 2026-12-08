const app = getApp();

Page({
  data: {
    user: null,
    works: [],
    projects: []
  },
  onShow() {
    this.setData({
      user: app.globalData.user,
      works: app.globalData.works || [],
      projects: app.globalData.projects || []
    });
  },
  openWork(e) {
    wx.navigateTo({ url: '/pages/detail/index?id=' + encodeURIComponent(e.currentTarget.dataset.id) });
  },
  onShareAppMessage() {
    return {
      title: (this.data.user ? this.data.user.name : '石头影像工作室') + ' · 个人影像品牌主页',
      path: '/pages/studio/index'
    };
  }
});
