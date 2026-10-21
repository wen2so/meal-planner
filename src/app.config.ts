export default defineAppConfig({
  pages: ['pages/index/index'],
  window: { navigationStyle: 'custom', backgroundColor: '#F8F7F1', backgroundTextStyle: 'dark' },
  permission: {
    'scope.userLocation': {
      desc: '用于根据当前位置获取天气和饮食推荐',
    },
  },
  requiredPrivateInfos: ['getLocation'],
  lazyCodeLoading: 'requiredComponents',
})
