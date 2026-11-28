export default defineAppConfig({
  pages: [
    'pages/index/index',
    'pages/menu/index',
    'pages/inventory/index',
    'pages/profile/index',
    'pages/detail/index',
    'pages/meal/index',
    'pages/edit/index',
    'pages/settings/index',
    'pages/cooking/index',
    'pages/complete/index',
    'pages/history/index',
  ],
  window: {
    navigationStyle: 'default',
    navigationBarBackgroundColor: '#F0F0E0',
    navigationBarTextStyle: 'black',
    backgroundColor: '#F0F0E0',
    backgroundTextStyle: 'dark',
  },
  tabBar: {
    color: '#5A6B2A',
    selectedColor: '#3E481D',
    backgroundColor: '#FFFFFF',
    borderStyle: 'white',
    list: [
      {
        pagePath: 'pages/index/index',
        text: '今天',
        iconPath: 'assets/icons/home-muted.png',
        selectedIconPath: 'assets/icons/home.png',
      },
      {
        pagePath: 'pages/menu/index',
        text: '菜谱',
        iconPath: 'assets/icons/book-muted.png',
        selectedIconPath: 'assets/icons/book.png',
      },
      {
        pagePath: 'pages/inventory/index',
        text: '食材',
        iconPath: 'assets/icons/fridge-muted.png',
        selectedIconPath: 'assets/icons/fridge.png',
      },
    ],
  },
  permission: {
    'scope.userLocation': {
      desc: '用于自动获取所在城市及天气，提供用餐搭配建议',
    },
  },
  requiredPrivateInfos: ['getLocation'],
  lazyCodeLoading: 'requiredComponents',
})
