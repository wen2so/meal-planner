import type { Dish } from './index'
/** Only the explicitly labelled local experience is populated with sample recipes. */
export function sampleDishes(): Dish[] { return [
 {id:'fish',name:'香煎三文鱼拼盘',category:'家常',photo:'salad',minutes:25,servings:2,ingredients:[{name:'三文鱼',qty:300,unit:'g'},{name:'菠菜',qty:100,unit:'g'},{name:'柠檬',qty:.5,unit:'个'}],steps:['擦干鱼肉，用少量盐和黑胡椒调味。','少油煎至熟透，配焯熟的时蔬装盘。'],tags:['高蛋白','少油'],allergens:['鱼类'],verified:true,creatorId:'local-yuan',revision:1},
 {id:'bowl',name:'田园蔬菜碗',category:'轻食',photo:'bowl',minutes:15,servings:2,ingredients:[{name:'菠菜',qty:100,unit:'g'},{name:'牛油果',qty:1,unit:'个'},{name:'胡萝卜',qty:50,unit:'g'}],steps:['清洗蔬菜并切成适口大小。','熟制需要加热的食材，再按喜好搭配。'],tags:['蔬菜优先','快手菜'],allergens:[],verified:true,creatorId:'local-me',revision:1},
 {id:'soup',name:'南瓜浓汤',category:'汤羹',photo:'soup',minutes:20,servings:2,ingredients:[{name:'南瓜',qty:200,unit:'g'},{name:'牛奶',qty:100,unit:'ml'}],steps:['南瓜切块，加水煮至软烂。','搅打细腻，加入牛奶，小火加热调味。'],tags:['应季','少油'],allergens:['乳制品'],verified:true,creatorId:'local-mom',revision:1},
 {id:'greens',name:'牛油果时蔬沙拉',category:'轻食',photo:'greens',minutes:12,servings:2,ingredients:[{name:'牛油果',qty:1,unit:'个'},{name:'菠菜',qty:100,unit:'g'},{name:'胡萝卜',qty:50,unit:'g'}],steps:['清洗蔬菜，切好牛油果和胡萝卜。','按实际口味调味；如加入坚果需重新核对过敏原。'],tags:['快手菜','蔬菜优先'],allergens:[],verified:false,creatorId:'local-me',revision:1}
] }
