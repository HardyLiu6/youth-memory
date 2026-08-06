-- 受控区县目录。区县名称和六位行政区划编码与前端 china-pca-code.json 保持一致。
CREATE TABLE district_catalog (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    district_code VARCHAR(6) NOT NULL,
    city_code VARCHAR(12) NOT NULL,
    district_name VARCHAR(64) NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT current_timestamp,
    CONSTRAINT uk_district_catalog_district_code UNIQUE (district_code),
    CONSTRAINT ck_district_catalog_district_code CHECK (district_code ~ '^[0-9]{6}$'),
    CONSTRAINT fk_district_catalog_city
        FOREIGN KEY (city_code) REFERENCES city_catalog(city_code)
        ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE INDEX idx_district_catalog_city_code
    ON district_catalog(city_code, district_code);

CREATE FUNCTION trg_set_district_catalog_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN
        NEW.updated_at = current_timestamp;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_district_catalog_updated_at
    BEFORE UPDATE ON district_catalog
    FOR EACH ROW EXECUTE FUNCTION trg_set_district_catalog_updated_at();

CREATE TRIGGER trg_district_catalog_block_delete
    BEFORE DELETE ON district_catalog
    FOR EACH ROW EXECUTE FUNCTION trg_block_physical_delete();

INSERT INTO district_catalog (district_code, district_name, city_code) VALUES
    ('110101', '东城区', '110100'),
    ('110102', '西城区', '110100'),
    ('110105', '朝阳区', '110100'),
    ('110106', '丰台区', '110100'),
    ('110107', '石景山区', '110100'),
    ('110108', '海淀区', '110100'),
    ('110109', '门头沟区', '110100'),
    ('110111', '房山区', '110100'),
    ('110112', '通州区', '110100'),
    ('110113', '顺义区', '110100'),
    ('110114', '昌平区', '110100'),
    ('110115', '大兴区', '110100'),
    ('110116', '怀柔区', '110100'),
    ('110117', '平谷区', '110100'),
    ('110118', '密云区', '110100'),
    ('110119', '延庆区', '110100'),
    ('310101', '黄浦区', '310100'),
    ('310104', '徐汇区', '310100'),
    ('310105', '长宁区', '310100'),
    ('310106', '静安区', '310100'),
    ('310107', '普陀区', '310100'),
    ('310109', '虹口区', '310100'),
    ('310110', '杨浦区', '310100'),
    ('310112', '闵行区', '310100'),
    ('310113', '宝山区', '310100'),
    ('310114', '嘉定区', '310100'),
    ('310115', '浦东新区', '310100'),
    ('310116', '金山区', '310100'),
    ('310117', '松江区', '310100'),
    ('310118', '青浦区', '310100'),
    ('310120', '奉贤区', '310100'),
    ('310151', '崇明区', '310100'),
    ('320102', '玄武区', '320100'),
    ('320104', '秦淮区', '320100'),
    ('320105', '建邺区', '320100'),
    ('320106', '鼓楼区', '320100'),
    ('320111', '浦口区', '320100'),
    ('320113', '栖霞区', '320100'),
    ('320114', '雨花台区', '320100'),
    ('320115', '江宁区', '320100'),
    ('320116', '六合区', '320100'),
    ('320117', '溧水区', '320100'),
    ('320118', '高淳区', '320100'),
    ('330102', '上城区', '330100'),
    ('330105', '拱墅区', '330100'),
    ('330106', '西湖区', '330100'),
    ('330108', '滨江区', '330100'),
    ('330109', '萧山区', '330100'),
    ('330110', '余杭区', '330100'),
    ('330111', '富阳区', '330100'),
    ('330112', '临安区', '330100'),
    ('330113', '临平区', '330100'),
    ('330114', '钱塘区', '330100'),
    ('330122', '桐庐县', '330100'),
    ('330127', '淳安县', '330100'),
    ('330182', '建德市', '330100'),
    ('420102', '江岸区', '420100'),
    ('420103', '江汉区', '420100'),
    ('420104', '硚口区', '420100'),
    ('420105', '汉阳区', '420100'),
    ('420106', '武昌区', '420100'),
    ('420107', '青山区', '420100'),
    ('420111', '洪山区', '420100'),
    ('420112', '东西湖区', '420100'),
    ('420113', '汉南区', '420100'),
    ('420114', '蔡甸区', '420100'),
    ('420115', '江夏区', '420100'),
    ('420116', '黄陂区', '420100'),
    ('420117', '新洲区', '420100'),
    ('440103', '荔湾区', '440100'),
    ('440104', '越秀区', '440100'),
    ('440105', '海珠区', '440100'),
    ('440106', '天河区', '440100'),
    ('440111', '白云区', '440100'),
    ('440112', '黄埔区', '440100'),
    ('440113', '番禺区', '440100'),
    ('440114', '花都区', '440100'),
    ('440115', '南沙区', '440100'),
    ('440117', '从化区', '440100'),
    ('440118', '增城区', '440100'),
    ('440303', '罗湖区', '440300'),
    ('440304', '福田区', '440300'),
    ('440305', '南山区', '440300'),
    ('440306', '宝安区', '440300'),
    ('440307', '龙岗区', '440300'),
    ('440308', '盐田区', '440300'),
    ('440309', '龙华区', '440300'),
    ('440310', '坪山区', '440300'),
    ('440311', '光明区', '440300'),
    ('500101', '万州区', '500100'),
    ('500102', '涪陵区', '500100'),
    ('500103', '渝中区', '500100'),
    ('500104', '大渡口区', '500100'),
    ('500105', '江北区', '500100'),
    ('500106', '沙坪坝区', '500100'),
    ('500107', '九龙坡区', '500100'),
    ('500108', '南岸区', '500100'),
    ('500109', '北碚区', '500100'),
    ('500110', '綦江区', '500100'),
    ('500111', '大足区', '500100'),
    ('500112', '渝北区', '500100'),
    ('500113', '巴南区', '500100'),
    ('500114', '黔江区', '500100'),
    ('500115', '长寿区', '500100'),
    ('500116', '江津区', '500100'),
    ('500117', '合川区', '500100'),
    ('500118', '永川区', '500100'),
    ('500119', '南川区', '500100'),
    ('500120', '璧山区', '500100'),
    ('500151', '铜梁区', '500100'),
    ('500152', '潼南区', '500100'),
    ('500153', '荣昌区', '500100'),
    ('500154', '开州区', '500100'),
    ('500155', '梁平区', '500100'),
    ('500156', '武隆区', '500100'),
    ('510104', '锦江区', '510100'),
    ('510105', '青羊区', '510100'),
    ('510106', '金牛区', '510100'),
    ('510107', '武侯区', '510100'),
    ('510108', '成华区', '510100'),
    ('510112', '龙泉驿区', '510100'),
    ('510113', '青白江区', '510100'),
    ('510114', '新都区', '510100'),
    ('510115', '温江区', '510100'),
    ('510116', '双流区', '510100'),
    ('510117', '郫都区', '510100'),
    ('510118', '新津区', '510100'),
    ('510121', '金堂县', '510100'),
    ('510129', '大邑县', '510100'),
    ('510131', '蒲江县', '510100'),
    ('510181', '都江堰市', '510100'),
    ('510182', '彭州市', '510100'),
    ('510183', '邛崃市', '510100'),
    ('510184', '崇州市', '510100'),
    ('510185', '简阳市', '510100'),
    ('610102', '新城区', '610100'),
    ('610103', '碑林区', '610100'),
    ('610104', '莲湖区', '610100'),
    ('610111', '灞桥区', '610100'),
    ('610112', '未央区', '610100'),
    ('610113', '雁塔区', '610100'),
    ('610114', '阎良区', '610100'),
    ('610115', '临潼区', '610100'),
    ('610116', '长安区', '610100'),
    ('610117', '高陵区', '610100'),
    ('610118', '鄠邑区', '610100'),
    ('610122', '蓝田县', '610100'),
    ('610124', '周至县', '610100')
ON CONFLICT (district_code) DO NOTHING;

ALTER TABLE food_map_profiles
    ADD COLUMN district_code VARCHAR(6),
    ADD CONSTRAINT fk_food_map_profiles_district
        FOREIGN KEY (district_code) REFERENCES district_catalog(district_code)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    ADD CONSTRAINT ck_food_map_profiles_district_code CHECK (district_code IS NULL OR district_code ~ '^[0-9]{6}$');

CREATE INDEX idx_food_map_profiles_district_code
    ON food_map_profiles(district_code);

-- 旧数据没有受控区县编码时不能安全回填，先停止其区县或精确级公开展示。
UPDATE food_map_profiles
SET visible = false,
    updated_at = current_timestamp
WHERE visible = true
  AND location_precision <> 'CITY'
  AND district_code IS NULL;

COMMENT ON TABLE district_catalog IS '区县目录表，保存受控区县行政区划编码与所属城市';
COMMENT ON COLUMN district_catalog.id IS '区县目录内部 ID';
COMMENT ON COLUMN district_catalog.district_code IS '区县六位行政区划编码，供外键和 API 使用';
COMMENT ON COLUMN district_catalog.city_code IS '所属城市业务编码，引用 city_catalog.city_code';
COMMENT ON COLUMN district_catalog.district_name IS '区县名称';
COMMENT ON COLUMN district_catalog.enabled IS '区县是否启用';
COMMENT ON COLUMN district_catalog.created_at IS '创建时间';
COMMENT ON COLUMN district_catalog.updated_at IS '更新时间，由触发器维护';
COMMENT ON COLUMN food_map_profiles.district_code IS '地图展示区县编码，引用 district_catalog.district_code';
