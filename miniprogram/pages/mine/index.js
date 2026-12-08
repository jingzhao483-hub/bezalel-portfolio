const app = getApp();

Page({
  data: {
    authenticated: false,
    showOwnerAuth: false,
    user: null,
    worksCount: 0,
    projectsCount: 0,
    editingBio: false,
    name: '石头影像',
    tagline: '独立影像创作者 · 导演 / 摄影 / 剪辑',
    bio: '用影像记录现场，也记录正在发生的故事。',
    contact: '',
    loginMode: 'code',
    quickCode: '',
    email: '',
    password: '',
    busy: false
  },
  onShow() {
    this.syncSession();
  },
  syncSession() {
    app
      .request('mp/bootstrap')
      .then((res) => {
        app.globalData.user = res.user;
        app.globalData.works = res.works || [];
        app.globalData.projects = res.projects || [];
        this.setData({
          authenticated: Boolean(res.authenticated),
          showOwnerAuth: false,
          user: res.user,
          worksCount: (res.works || []).length,
          projectsCount: (res.projects || []).length,
          name: (res.user && res.user.name) || '石头影像',
          tagline: (res.user && res.user.tagline) || '独立影像创作者 · 导演 / 摄影 / 剪辑',
          bio: (res.user && res.user.bio) || '用影像记录现场，也记录正在发生的故事。',
          contact: (res.user && res.user.contact) || ''
        });
      })
      .catch(() => {});
  },
  toggleOwnerAuth() {
    this.setData({ showOwnerAuth: !this.data.showOwnerAuth });
  },
  toggleEditBio() {
    this.setData({ editingBio: !this.data.editingBio });
  },
  onFieldInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [field]: e.detail.value });
  },
  saveBio() {
    if (!this.data.name.trim()) {
      wx.showToast({ title: '请填写名称', icon: 'none' });
      return;
    }
    this.setData({ busy: true });
    app
      .request('profile', {
        method: 'PATCH',
        data: {
          name: this.data.name.trim(),
          tagline: this.data.tagline.trim(),
          bio: this.data.bio.trim(),
          contact: this.data.contact.trim()
        }
      })
      .then(() => {
        this.setData({ editingBio: false });
        wx.showToast({ title: '个人简介已保存', icon: 'success' });
        this.syncSession();
      })
      .catch((err) => wx.showToast({ title: err.message || '保存失败', icon: 'none' }))
      .finally(() => this.setData({ busy: false }));
  },
  switchMode(e) { this.setData({ loginMode: e.currentTarget.dataset.mode }); },
  onCodeInput(e) { this.setData({ quickCode: e.detail.value }); },
  onEmailInput(e) { this.setData({ email: e.detail.value }); },
  onPasswordInput(e) { this.setData({ password: e.detail.value }); },
  submitQuickCode() {
    const code = (this.data.quickCode || '').replace(/\s+/g, '');
    if (code.length !== 6) {
      wx.showToast({ title: '请输入6位同步码', icon: 'none' });
      return;
    }
    this.setData({ busy: true });
    app
      .request('mp/code-login', { method: 'POST', data: { code } })
      .then((res) => {
        app.globalData.token = res.token;
        try { wx.setStorageSync('bezalel_mp_token', res.token); } catch (e) {}
        this.setData({ quickCode: '', showOwnerAuth: false });
        wx.showToast({ title: '已进入管理模式', icon: 'success' });
        this.syncSession();
      })
      .catch((err) => wx.showToast({ title: err.message || '验证失败', icon: 'none' }))
      .finally(() => this.setData({ busy: false }));
  },
  submitEmailLogin() {
    this.setData({ busy: true });
    app
      .request('login', { method: 'POST', data: { email: this.data.email, password: this.data.password } })
      .then((res) => {
        app.globalData.token = res.token;
        try { wx.setStorageSync('bezalel_mp_token', res.token); } catch (e) {}
        this.setData({ password: '', showOwnerAuth: false });
        wx.showToast({ title: '已进入管理模式', icon: 'success' });
        this.syncSession();
      })
      .catch((err) => wx.showToast({ title: err.message || '验证失败', icon: 'none' }))
      .finally(() => this.setData({ busy: false }));
  },
  logout() {
    app.request('logout', { method: 'POST' }).catch(() => {});
    app.globalData.token = '';
    try { wx.removeStorageSync('bezalel_mp_token'); } catch (e) {}
    this.setData({ authenticated: false, editingBio: false, showOwnerAuth: false });
    this.syncSession();
    wx.showToast({ title: '已切换为访客视角', icon: 'none' });
  },
  onShareAppMessage() {
    return {
      title: this.data.name + ' · 个人作品集',
      path: '/pages/home/index'
    };
  }
});
