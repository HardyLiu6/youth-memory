/**
 * 蹭饭地图 H5 行政区展示所需 adcode。
 *
 * 后端城市目录可直接返回 provinceAdcode/cityAdcode；为兼容历史聚合响应，
 * 前端使用这份受控映射补齐展示字段，不使用中文名作为业务主键。
 */

export const PROVINCE_ADCODE_BY_NAME: Record<string, string> = {
  北京市: '110000',
  上海市: '310000',
  广东省: '440000',
  浙江省: '330000',
  四川省: '510000',
  陕西省: '610000',
  湖北省: '420000',
  江苏省: '320000',
  云南省: '530000',
};

export const CITY_ADCODE_BY_CODE: Record<string, string> = {
  beijing: '110000',
  shanghai: '310000',
  guangzhou: '440100',
  shenzhen: '440300',
  hangzhou: '330100',
  chengdu: '510100',
  xian: '610100',
  wuhan: '420100',
  nanjing: '320100',
  kunming: '530100',
};

export function getProvinceAdcode(provinceName: string): string | undefined {
  return PROVINCE_ADCODE_BY_NAME[provinceName];
}

export function getCityAdcode(cityCode: string): string | undefined {
  return CITY_ADCODE_BY_CODE[cityCode];
}

export function withCityAdcodes<T extends { cityCode: string; provinceName: string }>(
  city: T,
): T & { provinceAdcode?: string; cityAdcode?: string } {
  return {
    ...city,
    provinceAdcode: (city as T & { provinceAdcode?: string }).provinceAdcode
      || getProvinceAdcode(city.provinceName),
    cityAdcode: (city as T & { cityAdcode?: string }).cityAdcode
      || getCityAdcode(city.cityCode),
  };
}
