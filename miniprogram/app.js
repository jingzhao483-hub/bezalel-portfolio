const config = require('./config');
const fallbackWorks = require('./works');

App({
  globalData: {
    token: '',
    user: null,
    works: [],
    projects: []
  },
  onLaunch() {
    try {
      const saved = wx.getStorageSync('bezalel_mp_token');
      if (saved) this.globalData.token = saved;
    } catch (e) {}
  },
  getApiBase() {
    return config.apiBase || config.lanBase || config.localBase;
  },
  request(path, options) {
    const opts = options || {};
    const token = this.globalData.token;
    const headers = Object.assign(
      { 'Content-Type': 'application/json', 'X-Pinggy-No-Screen': 'true' },
      token ? { Authorization: 'Bearer ' + token } : {},
      opts.header || {}
    );
    const tryBase = (base) =>
      new Promise((resolve, reject) => {
        wx.request({
          url: base + '/api/' + path,
          method: opts.method || 'GET',
          data: opts.data,
          header: headers,
          timeout: 12000,
          success(res) {
            if (res.statusCode >= 200 && res.statusCode < 300 && res.data && typeof res.data === 'object') {
              resolve(res.data);
            } else {
              const isGatewayHtml = typeof res.data === 'string';
              reject(
                Object.assign(new Error((res.data && res.data.error) || '请求失败'), {
                  httpError: !isGatewayHtml
                })
              );
            }
          },
          fail() {
            reject(new Error('无法连接工作室后端，请确认电脑端服务已启动'));
          }
        });
      });

    const candidates = [config.apiBase, config.lanBase, config.localBase].filter(
      (v, i, a) => Boolean(v) && a.indexOf(v) === i
    );
    let idx = 0;
    const next = () =>
      tryBase(candidates[idx]).catch((err) => {
        idx += 1;
        if (!err.httpError && idx < candidates.length) return next();
        throw err;
      });
    return next();
  },
  getFallbackWorks() {
    return fallbackWorks.map((w) => ({
      id: w.id,
      title: w.title,
      category: w.id === 'forest' ? '摄影' : w.id === 'interior' ? '系列' : '短片',
      role: w.role,
      description: w.note,
      coverUrl: '/assets/' + w.id + '.jpg',
      mediaUrl: '/assets/' + w.id + '.jpg',
      type: 'image/jpeg'
    }));
  }
});
