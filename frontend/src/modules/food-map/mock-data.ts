import type {
  CityAggregation,
  CityCatalogItem,
  FoodMapMember,
  FoodMapOptions,
  MyFoodMapProfile,
} from '@/types';
import { withCityAdcodes } from './adcodes';

type MockFoodMapMember = Omit<
  FoodMapMember,
  'realName' | 'avatarAssetId' | 'locationLat' | 'locationLng' | 'locationText'
> & Partial<Pick<
  FoodMapMember,
  'realName' | 'avatarAssetId' | 'locationLat' | 'locationLng' | 'locationText'
>>;

function completeMockMember(member: MockFoodMapMember): FoodMapMember {
  return {
    realName: null,
    avatarAssetId: null,
    locationLat: null,
    locationLng: null,
    locationText: null,
    ...member,
  };
}

/**
 * 蹭饭地图 mock 数据
 *
 * 后端未就绪或 VITE_USE_MOCK=true 时使用。
 * 城市经纬度使用高德 GCJ-02 坐标系，可直接传入高德地图渲染。
 */

/** mock 城市聚合（含经纬度，可用于真实高德地图标记） */
export const mockCityAggregations: CityAggregation[] = [
  {
    cityCode: 'beijing',
    cityName: '北京',
    provinceName: '北京市',
    longitude: 116.4074,
    latitude: 39.9042,
    visibleMemberCount: 31,
    openToMeetCount: 18,
    coffeeCount: 9,
  },
  {
    cityCode: 'shanghai',
    cityName: '上海',
    provinceName: '上海市',
    longitude: 121.4737,
    latitude: 31.2304,
    visibleMemberCount: 24,
    openToMeetCount: 15,
    coffeeCount: 12,
  },
  {
    cityCode: 'guangzhou',
    cityName: '广州',
    provinceName: '广东省',
    longitude: 113.2644,
    latitude: 23.1291,
    visibleMemberCount: 12,
    openToMeetCount: 7,
    coffeeCount: 4,
  },
  {
    cityCode: 'shenzhen',
    cityName: '深圳',
    provinceName: '广东省',
    longitude: 114.0579,
    latitude: 22.5431,
    visibleMemberCount: 16,
    openToMeetCount: 10,
    coffeeCount: 6,
  },
  {
    cityCode: 'hangzhou',
    cityName: '杭州',
    provinceName: '浙江省',
    longitude: 120.1551,
    latitude: 30.2741,
    visibleMemberCount: 9,
    openToMeetCount: 5,
    coffeeCount: 7,
  },
  {
    cityCode: 'chengdu',
    cityName: '成都',
    provinceName: '四川省',
    longitude: 104.0665,
    latitude: 30.5723,
    visibleMemberCount: 14,
    openToMeetCount: 8,
    coffeeCount: 3,
  },
  {
    cityCode: 'xian',
    cityName: '西安',
    provinceName: '陕西省',
    longitude: 108.9398,
    latitude: 34.3416,
    visibleMemberCount: 7,
    openToMeetCount: 4,
    coffeeCount: 2,
  },
  {
    cityCode: 'wuhan',
    cityName: '武汉',
    provinceName: '湖北省',
    longitude: 114.3055,
    latitude: 30.5928,
    visibleMemberCount: 11,
    openToMeetCount: 6,
    coffeeCount: 3,
  },
  {
    cityCode: 'nanjing',
    cityName: '南京',
    provinceName: '江苏省',
    longitude: 118.7969,
    latitude: 32.0603,
    visibleMemberCount: 8,
    openToMeetCount: 4,
    coffeeCount: 5,
  },
  {
    cityCode: 'kunming',
    cityName: '昆明',
    provinceName: '云南省',
    longitude: 102.8329,
    latitude: 24.8801,
    visibleMemberCount: 5,
    openToMeetCount: 2,
    coffeeCount: 1,
  },
].map(withCityAdcodes);

/** mock 城市目录 */
export const mockCityCatalog: CityCatalogItem[] = mockCityAggregations.map(
  ({ cityCode, cityName, provinceName, provinceAdcode, cityAdcode, longitude, latitude }) => ({
    cityCode,
    cityName,
    provinceName,
    provinceAdcode,
    cityAdcode,
    longitude,
    latitude,
  }),
);

/** 按城市分组的 mock 成员 */
const mockMembersByCity: Record<string, MockFoodMapMember[]> = {
  shanghai: [
    {
      userId: 'm1',
      nickname: '林同学',
      cityCode: 'shanghai',
      availabilityStatus: 'OPEN_TO_MEET',
      foodTags: ['COFFEE', 'HOT_POT', 'CITY_WALK'],
      message: '新到上海，周末常在浦东。咖啡和火锅都欢迎，提前一天说一声就好。',
      contacts: [
        { type: 'WECHAT', maskedValue: 'lin_****_2026', visibleToActiveUsers: true },
      ],
      updatedAt: new Date(Date.now() - 3 * 86400000).toISOString(),
    },
    {
      userId: 'm2',
      nickname: '陈同学',
      cityCode: 'shanghai',
      availabilityStatus: 'LIMITED_AVAILABILITY',
      foodTags: ['WEEKEND_MEAL'],
      message: '工作日较忙，周末可约，麻烦提前一周协调时间。',
      contacts: [],
      updatedAt: new Date(Date.now() - 400 * 86400000).toISOString(),
    },
    {
      userId: 'm3',
      nickname: '周同学',
      cityCode: 'shanghai',
      availabilityStatus: 'PASSING_BY',
      foodTags: ['MILK_TEA', 'CITY_WALK'],
      message: '经常出差，不一定在沪，路过可以问一声。',
      contacts: [],
      updatedAt: new Date().toISOString(),
    },
    {
      userId: 'm4',
      nickname: '吴同学',
      cityCode: 'shanghai',
      availabilityStatus: 'OPEN_TO_MEET',
      foodTags: ['COFFEE', 'CANTEEN_MEMORY'],
      message: '徐汇区，喜欢探索新咖啡店，也怀念大学食堂的味道。',
      contacts: [
        { type: 'EMAIL', maskedValue: 'wu***@example.com', visibleToActiveUsers: true },
      ],
      updatedAt: new Date(Date.now() - 15 * 86400000).toISOString(),
    },
  ],
  beijing: [
    {
      userId: 'm5',
      nickname: '赵同学',
      cityCode: 'beijing',
      availabilityStatus: 'OPEN_TO_MEET',
      foodTags: ['HOT_POT', 'BBQ', 'WEEKEND_MEAL'],
      message: '海淀，周末常约火锅和烤肉，人越多越好。',
      contacts: [
        { type: 'WECHAT', maskedValue: 'zhao_***_bj', visibleToActiveUsers: true },
      ],
      updatedAt: new Date(Date.now() - 7 * 86400000).toISOString(),
    },
    {
      userId: 'm6',
      nickname: '孙同学',
      cityCode: 'beijing',
      availabilityStatus: 'LIMITED_AVAILABILITY',
      foodTags: ['COFFEE'],
      message: '朝阳，工作日偶尔有空喝咖啡，需要提前约。',
      contacts: [],
      updatedAt: new Date(Date.now() - 30 * 86400000).toISOString(),
    },
  ],
  hangzhou: [
    {
      userId: 'm7',
      nickname: '郑同学',
      cityCode: 'hangzhou',
      availabilityStatus: 'OPEN_TO_MEET',
      foodTags: ['COFFEE', 'CITY_WALK', 'MILK_TEA'],
      message: '西湖边散步爱好者，奶茶咖啡都行，随时可约。',
      contacts: [
        { type: 'WECHAT', maskedValue: 'zheng_***_hz', visibleToActiveUsers: true },
      ],
      updatedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    },
  ],
  chengdu: [
    {
      userId: 'm8',
      nickname: '王同学',
      cityCode: 'chengdu',
      availabilityStatus: 'OPEN_TO_MEET',
      foodTags: ['HOT_POT', 'BBQ', 'CANTEEN_MEMORY'],
      message: '成都本地，火锅烧烤样样行，欢迎来蹭饭。',
      contacts: [
        { type: 'WECHAT', maskedValue: 'wang_***_cd', visibleToActiveUsers: true },
      ],
      updatedAt: new Date(Date.now() - 5 * 86400000).toISOString(),
    },
    {
      userId: 'm9',
      nickname: '李同学',
      cityCode: 'chengdu',
      availabilityStatus: 'PASSING_BY',
      foodTags: ['OTHER'],
      message: '出差路过成都，停留时间不定。',
      contacts: [],
      updatedAt: new Date(Date.now() - 60 * 86400000).toISOString(),
    },
  ],
};

/** 生成其他城市的默认 mock 成员 */
function generateDefaultMembers(cityCode: string, count: number): FoodMapMember[] {
  const names = ['张', '刘', '黄', '周', '徐', '马', '朱', '胡', '郭', '何'];
  const statuses: FoodMapMember['availabilityStatus'][] = [
    'OPEN_TO_MEET',
    'LIMITED_AVAILABILITY',
    'PASSING_BY',
  ];
  const tags: FoodMapMember['foodTags'] = [
    'COFFEE',
    'HOT_POT',
    'CITY_WALK',
    'WEEKEND_MEAL',
    'MILK_TEA',
  ];
  return Array.from({ length: count }, (_, i) => completeMockMember({
    userId: `${cityCode}_m${i}`,
    nickname: `${names[i % names.length]}同学`,
    cityCode,
    availabilityStatus: statuses[i % statuses.length],
    foodTags: [tags[i % tags.length], tags[(i + 2) % tags.length]],
    message: i % 2 === 0 ? '欢迎来约饭，提前联系即可。' : '工作日较忙，周末有空。',
    contacts: i % 3 === 0
      ? [{ type: 'WECHAT', maskedValue: `${cityCode}_***_${i}`, visibleToActiveUsers: true }]
      : [],
    updatedAt: new Date(Date.now() - (i * 10 + 1) * 86400000).toISOString(),
  }));
}

/** 获取指定城市的 mock 成员 */
export function getMockMembers(cityCode: string): FoodMapMember[] {
  if (mockMembersByCity[cityCode]) {
    return mockMembersByCity[cityCode].map(completeMockMember);
  }
  const agg = mockCityAggregations.find((c) => c.cityCode === cityCode);
  const count = agg ? Math.min(agg.visibleMemberCount, 5) : 3;
  return generateDefaultMembers(cityCode, count);
}

/** mock 选项 */
export const mockOptions: FoodMapOptions = {
  availabilityStatuses: ['OPEN_TO_MEET', 'LIMITED_AVAILABILITY', 'PASSING_BY'],
  foodTags: ['COFFEE', 'MILK_TEA', 'HOT_POT', 'BBQ', 'CANTEEN_MEMORY', 'CITY_WALK', 'WEEKEND_MEAL', 'OTHER'],
  privacyPolicyVersion: '2026.01',
  privacyPolicyText:
    '加入蹭饭地图后，已验证同学可以看到你选择的城市、约饭状态和你主动公开的资料。系统不会获取实时定位，也不会展示精确地址。你可以随时关闭地图展示。',
};

/** mock 我的资料 */
export const mockMyProfile: MyFoodMapProfile = {
  cityCode: 'shanghai',
  locationLat: 31.2304,
  locationLng: 121.4737,
  locationText: '上海市',
  locationPrecision: 'CITY',
  availabilityStatus: 'OPEN_TO_MEET',
  foodTags: ['COFFEE', 'CITY_WALK'],
  message: '欢迎来上海约饭！',
  visible: true,
  moderationStatus: 'NORMAL',
  privacyPolicyVersion: '2026.01',
  privacyConfirmedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};
