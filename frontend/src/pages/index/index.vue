<template>
  <view class="immersive">
    <!-- 滚动进度条 -->
    <view class="progress" :style="{ width: progressWidth + '%' }" />

    <!-- 顶部导航 -->
    <view :class="['nav', { scrolled: navScrolled }]">
      <view
        class="nav-brand"
        role="link"
        tabindex="0"
        aria-label="返回首页开场"
        @tap="scrollToAnchor('hero')"
        @keydown.enter.prevent="scrollToAnchor('hero')"
        @keydown.space.prevent="scrollToAnchor('hero')"
      >
        <view class="nav-brand-mk">青</view>
        <view class="nav-brand-text">
          <text class="nav-brand-title">青春档案馆</text>
          <text class="nav-brand-en">Youth Memory</text>
        </view>
      </view>
      <view class="nav-links">
        <view
          v-for="link in navLinkList"
          :key="link.anchor"
          :class="['nav-link', { active: activeAnchor === link.anchor }]"
          role="link"
          tabindex="0"
          :aria-current="activeAnchor === link.anchor ? 'location' : undefined"
          @tap="scrollToAnchor(link.anchor)"
          @keydown.enter.prevent="scrollToAnchor(link.anchor)"
          @keydown.space.prevent="scrollToAnchor(link.anchor)"
        >
          <text class="nav-link-dot" />
          {{ link.label }}
        </view>
      </view>
      <view
        class="nav-cta"
        role="link"
        tabindex="0"
        @tap="goLogin"
        @keydown.enter.prevent="goLogin"
        @keydown.space.prevent="goLogin"
      >快速开始</view>
    </view>

    <!-- 幕1：Hero 开场 — 使用 image 组件（拍立得已验证可靠） -->
    <section class="act hero" id="act-hero">
      <view class="hero-bg">
        <!-- 用 image 组件加载背景图，确保 uni-app H5 可靠渲染 -->
        <image
          class="hero-bg-img"
          :class="{ paused: !kenBurnsOn }"
          src="/static/images/hero-bg.jpg"
          mode="aspectFill"
        />
      </view>
      <view v-if="grainOn" class="grain" />
      <view class="hero-content">
        <view class="hero-eyebrow">Class of 2026 · 把大学存档</view>
        <view class="hero-title">
          <view class="hero-title-line"><text class="hero-title-span">青春</text></view>
          <view class="hero-title-line"><text class="hero-title-span hero-title-gold">档案馆</text></view>
        </view>
        <view class="hero-sub">把大学存档，把未来连起来。</view>
        <view class="hero-copy">
          保存个人资料、城市近况和联系偏好。让可信同学在未来仍能温和地找到彼此——成员可信，城市级展示，隐私默认保护。
        </view>
        <view class="hero-actions">
          <view class="btn-hero primary" role="link" tabindex="0" @tap="goLogin" @keydown.enter.prevent="goLogin" @keydown.space.prevent="goLogin">登录档案馆</view>
          <view class="btn-hero ghost" role="link" tabindex="0" @tap="goRegister" @keydown.enter.prevent="goRegister" @keydown.space.prevent="goRegister">注册（需邀请码）</view>
        </view>
      </view>
      <view class="scroll-hint">
        <text>SCROLL</text>
        <view class="scroll-hint-line" />
      </view>
    </section>

    <!-- 幕2：数据足迹（横向 pin 滚动） -->
    <section class="act act-data" id="act-data">
      <view class="data-inner">
        <!-- 背景层 -->
        <view class="data-bg-layer">
          <svg viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid slice">
            <g fill="none" stroke="rgba(196,111,63,.14)" stroke-width="1">
              <path d="M-20,140 C200,90 420,190 620,130 C820,80 1020,170 1240,120" />
              <path d="M-20,260 C200,210 420,310 620,250 C820,200 1020,290 1240,240" />
              <path d="M-20,390 C200,340 420,440 620,380 C820,330 1020,420 1240,370" />
              <path d="M-20,510 C200,460 420,560 620,500 C820,450 1020,540 1240,490" />
            </g>
            <g v-for="(dot, i) in bgDots" :key="'bg-' + i">
              <circle :cx="dot.cx" :cy="dot.cy" r="2.5" :fill="dot.fill" />
              <circle :cx="dot.cx" :cy="dot.cy" r="7" fill="none" :stroke="dot.stroke" />
            </g>
          </svg>
        </view>

        <!-- 横向滚动轨道 -->
        <view class="data-track">
          <!-- 面板 0：标题介绍 -->
          <view class="data-panel data-panel-intro">
            <view class="act-label">
              Chapter 02 · 同学的足迹
              <text class="act-label-tag">示例数据</text>
            </view>
            <view class="act-title">
              四年同窗，散落各处。<text class="act-title-em">但从未走散。</text>
            </view>
            <view class="data-intro-hint">
              <text class="data-intro-arrow">→</text> 向下滚动，看同学们的足迹
            </view>
          </view>

          <!-- 面板 1~4：数据卡片 -->
          <view
            v-for="(cell, i) in dataCells"
            :key="'panel-' + i"
            class="data-panel data-panel-num"
          >
            <view class="data-panel-index">0{{ i + 1 }} / 0{{ dataCells.length }}</view>
            <view class="data-num" :ref="(el) => setNumRef(el as unknown as HTMLElement, i)">
              <text class="data-num-text">{{ displayNums[i] }}</text>
              <text v-if="cell.unit" class="data-num-unit">{{ cell.unit }}</text>
            </view>
            <view class="data-label">{{ cell.label }}</view>
            <view class="data-desc">{{ cell.desc }}</view>
          </view>
        </view>

        <!-- 波浪线 -->
        <view class="data-wave-bg">
          <svg viewBox="0 0 1000 200" preserveAspectRatio="none" class="wave-svg">
            <defs>
              <linearGradient id="waveGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stop-color="#c46f3f" />
                <stop offset="50%" stop-color="#d4a574" />
                <stop offset="100%" stop-color="#c46f3f" />
              </linearGradient>
            </defs>
            <path
              class="wave-glow"
              d="M0,100 C125,100 125,30 250,30 C375,30 500,170 625,170 C750,170 875,30 1000,30"
            />
            <path
              class="wave-path"
              d="M0,100 C125,100 125,30 250,30 C375,30 500,170 625,170 C750,170 875,30 1000,30"
            />
          </svg>
        </view>

        <!-- 进度指示器 -->
        <view class="data-progress-h">
          <view
            v-for="(cell, i) in dataCells"
            :key="'dph-' + i"
            :class="['data-progress-dot', { on: activePanel >= i, cur: activePanel === i }]"
          />
        </view>
      </view>
    </section>

    <!-- 幕3：时光长廊 -->
    <section class="act act-gallery" id="act-gallery">
      <view class="gallery-wrap">
        <view class="act-label reveal">Chapter 03 · 时光长廊</view>
        <view class="gallery-intro">
          <view class="act-title reveal d1">
            那些被时间<text class="act-title-em">温柔挽留</text>的瞬间。
          </view>
          <view class="gallery-intro-text reveal d2">
            从同窗相聚、毕业抛帽到熟悉的校园与生活空间，每一帧都留住一段青春。在这里，这些影像会被<text class="gallery-em">妥善存档</text>，等你随时回来翻看。
          </view>
        </view>
        <view class="polaroid-wall">
          <view
            v-for="(p, i) in polaroids"
            :key="p.img"
            :class="['polaroid', 'reveal', 'd' + ((i % 4) + 1)]"
          >
            <view class="polaroid-tape" />
            <view :class="['polaroid-ph', `tone-${p.tone}`]">
              <view
                class="polaroid-img"
                role="img"
                :aria-label="p.alt"
                :style="{ backgroundImage: `url(${p.img})`, backgroundPosition: p.position }"
              />
            </view>
            <view class="polaroid-cap">
              {{ p.cap }}
              <text class="polaroid-cap-small">{{ p.date }}</text>
            </view>
          </view>
        </view>
      </view>
    </section>

    <!-- 幕4：蹭饭地图引子 -->
    <section class="act act-map" id="act-map">
      <view class="map-bg" />
      <view class="map-wrap">
        <view class="map-text">
          <view class="act-label reveal">Chapter 04 · 蹭饭地图</view>
          <view class="act-title reveal d1">
            下一顿饭，<text class="act-title-em">也许就从这里开始。</text>
          </view>
          <view class="map-text-p reveal d2">
            毕业后散落各城，但城市级的<text class="gallery-em">约饭地图</text>让重逢变得简单。看看哪座城市有愿意联系的同学，一杯咖啡、一顿火锅，老同学的温度从未走远。
          </view>
          <view class="map-example-note reveal d3">城市分布示意 · 非实时成员数据</view>
          <view class="map-cities reveal d3">
            <view v-for="city in mapCities" :key="city.name" class="map-city">
              {{ city.name }} <text class="map-city-num">{{ city.count }}</text>
            </view>
          </view>
          <view class="btn-hero primary reveal d4" role="link" tabindex="0" @tap="goFoodMap" @keydown.enter.prevent="goFoodMap" @keydown.space.prevent="goFoodMap">打开蹭饭地图</view>
        </view>
        <view class="map-visual reveal d2">
          <!-- preserveAspectRatio 改为合法值 "none"（原 "xnone" 会报错） -->
          <svg viewBox="0 0 400 480" preserveAspectRatio="none">
            <g fill="none" stroke="rgba(212,165,116,.25)" stroke-width="1">
              <path d="M-10,120 C80,80 160,140 240,100 C320,70 400,120 420,100" />
              <path d="M-10,200 C80,160 170,220 250,180 C330,150 400,200 420,180" />
              <path d="M-10,280 C80,240 170,300 250,260 C330,230 400,280 420,260" />
              <path d="M-10,360 C80,320 170,380 250,340 C330,310 400,360 420,340" />
            </g>
            <g fill="none" stroke="rgba(196,111,63,.15)" stroke-width="0.5" stroke-dasharray="3 5">
              <path d="M200,-10 L200,490" />
              <path d="M100,-10 L100,490" />
              <path d="M300,-10 L300,490" />
            </g>
          </svg>
          <view
            v-for="(pin, i) in mapPins"
            :key="'mp-' + i"
            :class="['map-pin', { sel: selectedPin === i }]"
            :style="{ left: pin.left, top: pin.top }"
            role="button"
            tabindex="0"
            :aria-pressed="selectedPin === i"
            :aria-label="`选择城市示意点：${pin.label}`"
            @tap="selectedPin = i"
            @keydown.enter.prevent="selectedPin = i"
            @keydown.space.prevent="selectedPin = i"
          >
            <view class="map-pin-b">{{ pin.label }}</view>
            <view class="map-pin-d" />
          </view>
        </view>
      </view>
    </section>

    <!-- 幕5：召唤 CTA — 使用 view + backgroundImage（CTA 背景不需要精确控制） -->
    <section class="act act-cta" id="act-cta">
      <view
        class="cta-bg"
        :style="{ backgroundImage: `url(/static/images/hero-bg.jpg)` }"
      />
      <view class="cta-wrap">
        <view class="act-label reveal cta-label">Chapter 05 · 把未来连起来</view>
        <view class="cta-title reveal d1">
          大学结束，<text class="act-title-em">但同窗不会。</text>
        </view>
        <view class="cta-copy reveal d2">
          把那些来不及说完的话、那些没来得及赴的约，都存进档案馆。下一个城市，下一顿饭，下一段路——老同学，一直在。
        </view>
        <view class="cta-actions reveal d3">
          <view class="btn-hero primary" role="link" tabindex="0" @tap="goLogin" @keydown.enter.prevent="goLogin" @keydown.space.prevent="goLogin">登录档案馆</view>
          <view class="btn-hero ghost" role="link" tabindex="0" @tap="goRegister" @keydown.enter.prevent="goRegister" @keydown.space.prevent="goRegister">注册（需邀请码）</view>
        </view>
      </view>
    </section>

    <view class="film-end">
      <view v-for="i in 30" :key="'fe-' + i" class="film-end-hole" />
    </view>

    <view class="footer">
      <view class="footer-quote">把大学存档，把未来连起来。</view>
      <view class="footer-tags">
        <text>成员可信</text>·<text>城市级展示</text>·<text>隐私默认保护</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, onUnmounted } from 'vue'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

// 注册 GSAP 插件（必须在最前面）
gsap.registerPlugin(ScrollTrigger)

// ======== 响应式状态 ========
const progressWidth = ref(0)
const navScrolled = ref(false)
const activeAnchor = ref('hero')
const selectedPin = ref(0)
const grainOn = ref(true)
const kenBurnsOn = ref(true)

// 幕2：横向滚动状态
const activePanel = ref(0) // 当前激活的数据面板索引 0~3
const numRefs: HTMLElement[] = [] // 数字元素 DOM 引用（用 ref 函数收集）
function setNumRef(el: unknown, i: number) {
  if (el && (el as HTMLElement).nodeType) numRefs[i] = el as HTMLElement
}

const navLinkList = [
  { anchor: 'hero', label: '开场' },
  { anchor: 'data', label: '足迹' },
  { anchor: 'gallery', label: '时光' },
  { anchor: 'map', label: '地图' },
  { anchor: 'cta', label: '加入' },
]

const bgDots = [
  { cx: 160, cy: 130, fill: 'rgba(212,165,116,.7)', stroke: 'rgba(212,165,116,.22)' },
  { cx: 380, cy: 220, fill: 'rgba(212,165,116,.6)', stroke: 'rgba(212,165,116,.2)' },
  { cx: 620, cy: 150, fill: 'rgba(212,165,116,.7)', stroke: 'rgba(212,165,116,.22)' },
  { cx: 860, cy: 240, fill: 'rgba(212,165,116,.55)', stroke: 'rgba(212,165,116,.18)' },
  { cx: 1050, cy: 180, fill: 'rgba(212,165,116,.6)', stroke: 'rgba(212,165,116,.2)' },
  { cx: 280, cy: 400, fill: 'rgba(212,165,116,.5)', stroke: 'rgba(212,165,116,.16)' },
  { cx: 540, cy: 470, fill: 'rgba(212,165,116,.55)', stroke: 'rgba(212,165,116,.18)' },
  { cx: 780, cy: 420, fill: 'rgba(212,165,116,.5)', stroke: 'rgba(212,165,116,.16)' },
  { cx: 980, cy: 500, fill: 'rgba(212,165,116,.45)', stroke: 'rgba(212,165,116,.14)' },
]

// 数据单元格定义（横向滚动，不再需要绝对定位坐标）
const dataCells = [
  { count: 248, unit: '', label: '已验证同学', desc: '经过邀请与审核的\n可信成员' },
  { count: 31, unit: '', label: '覆盖城市', desc: '从北到南\n城市级定位' },
  { count: 1420, unit: '', label: '同学示例', desc: '静态展示\n并非实时成员' },
  { count: 86, unit: '%', label: '资料完整度', desc: '同学们认真\n维护着彼此' },
]

// ======== 数字显示状态（纯响应式驱动，不依赖 DOM 操作） ========
// displayNums 存的是 toLocaleString() 后的千分位字符串（如 "1,420"），故为 string[]
const displayNums = reactive<string[]>(dataCells.map(() => '0'))
const numLit = reactive<boolean[]>(dataCells.map(() => false))

const polaroids = [
  {
    img: '/static/images/home-gallery/classmates-bench.jpg',
    position: 'center', tone: 'amber', cap: '同窗时光', date: '相聚 · 户外',
    alt: '五位年轻人并肩坐在户外长椅上',
  },
  {
    img: '/static/images/home-gallery/graduation-hats.jpg',
    position: 'center', tone: 'film', cap: '毕业抛帽', date: '毕业季 · 抛帽瞬间',
    alt: '毕业生背对镜头将学士帽抛向天空',
  },
  {
    img: '/static/images/home-gallery/library-building.jpg',
    position: 'center', tone: 'paper', cap: '图书馆', date: '校园建筑 · 草坪前',
    alt: '草坪前方的红砖校园建筑',
  },
  {
    img: '/static/images/home-gallery/group-collaboration.jpg',
    position: 'center', tone: 'sunset', cap: '小组共创', date: '围桌 · 笔记本电脑',
    alt: '几位同学围在桌边查看笔记本电脑',
  },
  {
    img: '/static/images/home-gallery/youth-living-space.jpg',
    position: 'center', tone: 'film', cap: '青春居所', date: '室内 · 生活空间',
    alt: '摆有沙发与绿植的明亮室内空间',
  },
  {
    img: '/static/images/home-gallery/campus-daily-study.jpg',
    position: 'center', tone: 'sunset', cap: '校园日常', date: '教室 · 学习时刻',
    alt: '学生在教室座位上阅读和书写',
  },
  {
    img: '/static/images/home-gallery/campus-building.jpg',
    position: 'center', tone: 'paper', cap: '校园一角', date: '校园建筑 · 蓝天',
    alt: '蓝天下草坪旁的红砖校园建筑',
  },
  {
    img: '/static/images/hero-bg.jpg',
    position: 'center', tone: 'amber', cap: '毕业合影', date: '毕业季 · 并肩的背影',
    alt: '毕业生背对镜头并肩站立，将学士帽抛向天空',
  },
]

const mapCities = [
  { name: '北京', count: 31 },
  { name: '上海', count: 24 },
  { name: '深圳', count: 18 },
  { name: '广州', count: 12 },
  { name: '成都', count: 14 },
  { name: '杭州', count: 9 },
  { name: '+ 25 座城市', count: '' },
]

const mapPins = [
  { left: '74%', top: '58%', label: '上海 · 24' },
  { left: '66%', top: '48%', label: '广州 · 12' },
  { left: '80%', top: '38%', label: '北京 · 31' },
  { left: '84%', top: '32%', label: '杭州 · 9' },
  { left: '40%', top: '44%', label: '成都 · 14' },
  { left: '34%', top: '62%', label: '昆明 · 5' },
]

let scrollCleanup: (() => void) | null = null
let gsapCtx: gsap.Context | null = null

onMounted(() => {
  // 防御 HMR 状态残留：reactive 在热更新时会保留旧值（如已计数的 248），
  // 强制重置为初始态，确保每次挂载都是干净的"0 + 未点亮"
  dataCells.forEach((_, i) => {
    displayNums[i] = '0'
    numLit[i] = false
  })

  initScrollTracking()
  initRevealObserver()
  initGSAPAnimations()
})

onUnmounted(() => {
  scrollCleanup?.()
  gsapCtx?.revert()
})

/* ======== 滚动追踪（导航吸顶 + 进度条 + 锚点活跃） ======== */
function initScrollTracking() {
  function getScrollTop(): number {
    return window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0
  }
  function getScrollHeight(): number {
    return Math.max(
      document.body.scrollHeight,
      document.documentElement.scrollHeight,
      document.body.offsetHeight,
      document.documentElement.offsetHeight,
    )
  }

  const handleScroll = () => {
    const st = getScrollTop()
    const sh = getScrollHeight() - window.innerHeight
    navScrolled.value = st > 60
    progressWidth.value = sh > 0 ? (st / sh) * 100 : 0
  }

  window.addEventListener('scroll', handleScroll, { passive: true })
  handleScroll()

  scrollCleanup = () => window.removeEventListener('scroll', handleScroll)

  // 锚点 IntersectionObserver
  let activeIO: IntersectionObserver | null = null
  const sectionEls: { id: string; el: Element }[] = []
  navLinkList.forEach((link) => {
    const el = document.getElementById('act-' + link.anchor)
    if (el) sectionEls.push({ id: link.anchor, el })
  })

  activeIO = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          const s = sectionEls.find((x) => x.el === e.target)
          if (s) activeAnchor.value = s.id
        }
      })
    },
    { threshold: 0.2, rootMargin: '-10% 0px -50% 0px' },
  )
  sectionEls.forEach((s) => activeIO!.observe(s.el))

  const prevCleanup = scrollCleanup
  scrollCleanup = () => {
    activeIO?.disconnect()
    prevCleanup?.()
  }
}

/* ======== 滚动揭示动画（IntersectionObserver） ======== */
function initRevealObserver() {
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('in')
          io.unobserve(e.target)
        }
      })
    },
    { threshold: 0.12 },
  )
  document.querySelectorAll('.reveal').forEach((el) => io.observe(el))
}

/* ======== 计数动画（requestAnimationFrame + expoOut 缓动） ======== */
function startCount(idx: number, target: number) {
  const DURATION = 2200
  const START = performance.now()
  const rtick = (now: number) => {
    const progress = Math.min((now - START) / DURATION, 1)
    const ease = progress >= 1 ? 1 : 1 - Math.pow(2, -10 * progress)
    displayNums[idx] = Math.floor(ease * target).toLocaleString()
    if (progress < 1) {
      requestAnimationFrame(rtick)
    } else {
      displayNums[idx] = target.toLocaleString()
    }
  }
  requestAnimationFrame(rtick)
}

/* ======== GSAP 动画（横向 pin 滚动 + 入场序列） ======== */
function initGSAPAnimations() {
  gsapCtx = gsap.context(() => {
    // ---- 幕2：横向 pin 滚动（gsap-scrolltrigger 官方 horizontal 模式） ----
    // 架构：track 横移 tween + pin + scrub；onUpdate 从 self.progress 驱动一切
    //
    // 时序映射（统一基于总面板数 N）：
    //   track 含 intro + 4 数据面板 = 5 屏，宽度 500vw
    //   p ∈ [0,1] 线性映射到面板位置 p*N ∈ [0,N]
    //     p=0    → intro 居中
    //     p=1/N  → 数据面板 0 居中
    //     p=j/N... → 数据面板 j-1 居中
    //     p=1    → 数据面板 3 居中（末屏）
    //   由此派生：xPercent、activePanel、数字对焦、计数、波浪绘制
    const dataSection = document.getElementById('act-data')
    const track = dataSection?.querySelector('.data-track') as HTMLElement | null
    const bgLayer = dataSection?.querySelector('.data-bg-layer') as HTMLElement | null
    const wavePathEl = document.querySelector('.wave-path') as SVGPathElement | null

    if (dataSection && track) {
      const segCount = dataCells.length // 数据面板数 = 4
      const N = segCount + 1            // 含 intro 的总面板数 = 5

      // 波浪线：用真实路径长度驱动绘制（比 pathLength="1" 可靠）
      // 初始化 dasharray=总长（一整条作为 dash），dashoffset=总长（完全隐藏）
      // onUpdate 里 dashoffset 从总长→0，实现从起点逐步绘制到终点
      let waveLen = 0
      if (wavePathEl) {
        try {
          waveLen = wavePathEl.getTotalLength() || 0
        } catch {
          waveLen = 0
        }
        if (waveLen > 0) {
          gsap.set(wavePathEl, {
            strokeDasharray: waveLen,
            strokeDashoffset: waveLen,
          })
        }
      }

      // 收集数据面板元素（用于对焦联动 class）
      const panelEls = Array.from(
        dataSection.querySelectorAll('.data-panel-num'),
      ) as HTMLElement[]

      // 主横向移动 tween（官方要求 ease: 'none'）
      // 需移动 (N-1) 屏 = track 宽度的 (N-1)/N，故 xPercent = -((N-1)/N)*100 = -80
      gsap.to(track, {
        xPercent: -((N - 1) / N) * 100,
        ease: 'none',
        scrollTrigger: {
          trigger: dataSection,
          pin: true,
          scrub: 1,
          // 每屏 100vh 滚动距离，共 N-1 屏
          end: () => `+=${window.innerHeight * (N - 1)}`,
          invalidateOnRefresh: true,
          anticipatePin: 1,
          onUpdate(self) {
            const p = self.progress // 0~1

            // 1. 进度点：当前接近居中的面板
            //    移动 N-1 屏，每屏对应 progress 增量 1/(N-1) = 1/segCount
            //    curPanel = round(p*(N-1))：0=intro，1~4=数据面板 0~3
            //    activePanel = clamp(curPanel-1, 0, segCount-1)
            const curPanel = Math.round(p * (N - 1))
            activePanel.value = Math.max(0, Math.min(segCount - 1, curPanel - 1))

            // 2. 背景视差（线性）
            if (bgLayer) gsap.set(bgLayer, { xPercent: -15 * p })

            // 3. 波浪线绘制（前置压缩 + easeInOut，让波浪尽早出现并渐进生长）
            //    基于真实路径长度 waveLen 驱动 dashoffset：waveLen→0 从起点逐步绘制到终点
            if (wavePathEl && waveLen > 0) {
              const raw = Math.max(0, Math.min(1, (p - 0.05) / 0.8)) // [0,0.85] → [0,1]
              const eased = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2 // easeInOutQuad
              gsap.set(wavePathEl, { strokeDashoffset: waveLen * (1 - eased) })
            }

            // 4. 数字对焦 + 计数 + 设计感动画
            //    颜色：rgb(111,101,90)灰暗 → rgb(232,201,160)明亮金（线性插值）
            //    光晕：随对焦增强，集中在中心（平方衰减让光晕不弥散）
            //    对焦触发：brightness 脉冲闪光（filter 不与 transform/opacity 冲突）
            //    panel 联动：focused class 控制 index/label/desc 联动
            for (let j = 0; j < segCount; j++) {
              const center = (j + 1) / segCount
              const half = 0.5 / segCount
              const dist = Math.abs(p - center) / half // 0=正中心，1=边缘
              const local = Math.max(0, Math.min(1, 1 - dist)) // 0~1

              if (numRefs[j]) {
                // 颜色灰暗→明亮线性插值
                const r = Math.round(111 + (232 - 111) * local)
                const g = Math.round(101 + (201 - 101) * local)
                const b = Math.round(90 + (160 - 90) * local)
                // 光晕强度（平方让光晕集中在对焦中心）
                const glow = local * local * 0.6
                const blur = 8 + local * 42
                gsap.set(numRefs[j], {
                  opacity: 0.22 + local * 0.78,
                  scale: 0.86 + local * 0.14,
                  color: `rgb(${r}, ${g}, ${b})`,
                  textShadow: `0 0 ${blur}px rgba(212, 165, 116, ${glow})`,
                })
              }

              // 对焦触发：进入中心区时启动计数 + 高光脉冲
              if (local > 0.5 && !numLit[j]) {
                numLit[j] = true
                startCount(j, dataCells[j].count)
                // 高光脉冲：brightness 从 1.9 衰减到 1，产生闪光感
                // filter 不与 transform/opacity/color 冲突，可独立动画
                if (numRefs[j]) {
                  gsap.fromTo(
                    numRefs[j],
                    { filter: 'brightness(1.9) saturate(1.3)' },
                    { filter: 'brightness(1) saturate(1)', duration: 0.7, ease: 'power2.out' },
                  )
                }
                // panel 联动：加 focused class 让 index/label/desc 变亮上浮
                if (panelEls[j]) panelEls[j].classList.add('focused')
              }
              // 离开对焦区：重置
              if (local < 0.15 && numLit[j]) {
                numLit[j] = false
                displayNums[j] = '0'
                if (panelEls[j]) panelEls[j].classList.remove('focused')
              }
            }
          },
        },
      })
    }

    // ---- Hero 文字入场时间轴 ----
    const heroTl = gsap.timeline({ delay: 0.5 })
    heroTl
      .fromTo('.hero-eyebrow', { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 0)
      .fromTo('.hero-title-span', { y: '110%' }, { y: '0%', stagger: 0.22, duration: 1.1, ease: 'power4.out' }, 0.2)
      .fromTo('.hero-sub', { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 0.7)
      .fromTo('.hero-copy', { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 0.9)
      .fromTo('.hero-actions', { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 1.1)
      .fromTo('.scroll-hint', { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 1.4)

    // ---- 导航栏滚动过渡（通过 ScrollTrigger） ----
    ScrollTrigger.create({
      start: 'top -80',
      end: 99999,
      onUpdate: (self) => {
        const nav = document.querySelector('.nav') as HTMLElement | null
        if (nav) {
          if (self.scroll() > 60) nav.classList.add('scrolled')
          else nav.classList.remove('scrolled')
        }
      },
    })

    // ---- 拍立得交错入场 ----
    gsap.fromTo('.polaroid',
      { y: 70, rotation: () => (Math.random() - 0.5) * 14, opacity: 0 },
      {
        y: 0,
        rotation: (i) => [ -3, 2, -1.5, 2.5, 1.5, -2, 3, -2.5 ][i as number],
        opacity: 1,
        stagger: { each: 0.11, from: 'random' },
        duration: 1,
        ease: 'back.out(1.4)',
        scrollTrigger: {
          trigger: '.polaroid-wall',
          start: 'top 82%',
          once: true,
        },
      },
    )

    // ---- 城市标签弹跳 ----
    gsap.fromTo('.map-city',
      { scale: 0, opacity: 0 },
      {
        scale: 1,
        opacity: 1,
        stagger: 0.07,
        duration: 0.55,
        ease: 'back.out(2.5)',
        scrollTrigger: {
          trigger: '.map-cities',
          start: 'top 84%',
          once: true,
        },
      },
    )

    // ---- 地图 pin 弹入 ----
    gsap.fromTo('.map-pin',
      { y: 28, opacity: 0, scale: 0.45 },
      {
        y: 0,
        opacity: 1,
        scale: 1,
        stagger: 0.09,
        duration: 0.75,
        ease: 'elastic.out(1, 0.55)',
        scrollTrigger: {
          trigger: '.map-visual',
          start: 'top 78%',
          once: true,
        },
      },
    )

    // ---- 胶片齿孔旋转入场 ----
    gsap.fromTo('.film-end-hole',
      { scaleY: 0, transformOrigin: 'center' },
      {
        scaleY: 1,
        stagger: 0.028,
        duration: 0.35,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: '.film-end',
          start: 'top 94%',
          once: true,
        },
      },
    )
  })

  // 确保 uni-app 异步渲染后所有 ScrollTrigger 位置计算准确
  ScrollTrigger.refresh()
}

/* ======== 工具方法 ======== */
function scrollToAnchor(anchor: string) {
  const el = document.getElementById('act-' + anchor)
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  activeAnchor.value = anchor
}

function goLogin() {
  uni.navigateTo({ url: '/pages/auth/login' })
}

function goRegister() {
  uni.navigateTo({ url: '/pages/auth/register' })
}

function goFoodMap() {
  uni.switchTab({ url: '/pages/food-map/index' })
}
</script>

<style lang="scss">
/* 覆盖全局 page 背景 */
page {
  background: #1a1410 !important;
}
html {
  scroll-behavior: smooth;
}
</style>

<style lang="scss" scoped>
.immersive {
  --ink: #1a1410;
  --ink-soft: #2a1f17;
  --chestnut: #3d2817;
  --film: #c46f3f;
  --gold: #d4a574;
  --gold-soft: #e8c9a0;
  --cream: #f4e8d8;
  --paper: #fffdf8;
  --text: #f2ece2;
  --text-mute: #a89c8c;
  --text-dim: #6f655a;
  --focus-ring: #ffe1b9;
  --serif-en: 'Cormorant Garamond', Georgia, serif;
  --serif-cn: 'Noto Serif SC', 'Songti SC', 'STSong', serif;
  --sans: 'Inter', -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif;
  --ease: cubic-bezier(0.22, 0.61, 0.36, 1);
  --ease-slow: cubic-bezier(0.4, 0, 0.2, 1);

  font-family: var(--sans);
  background: var(--ink);
  color: var(--text);
  /* overflow: clip 裁剪横向溢出但不创建滚动容器，避免破坏 GSAP pin 的 fixed 定位 */
  overflow-x: clip;
  min-height: 100vh;
}

[role='link']:focus-visible,
[role='button']:focus-visible {
  outline: 3px solid var(--focus-ring);
  outline-offset: 4px;
}

/* ========== 滚动进度条 ========== */
.progress {
  position: fixed;
  top: 0;
  left: 0;
  height: 3px;
  z-index: 100;
  background: linear-gradient(90deg, var(--film), var(--gold));
  box-shadow: 0 0 12px var(--film);
  transition: width 0.08s linear;
}

/* ========== 顶部导航 ========== */
.nav {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 24px 48px;
  transition: all 0.45s cubic-bezier(0.22, 0.61, 0.36, 1);
  pointer-events: none;

  & > * { pointer-events: auto; }
}

.nav.scrolled {
  padding: 14px 48px;
  background: rgba(26, 20, 16, 0.92);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border-bottom: 1px solid rgba(196, 111, 63, 0.18);
  box-shadow: 0 4px 30px rgba(0, 0, 0, 0.35);
}

.nav-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  cursor: pointer;
}

.nav-brand-mk {
  width: 38px;
  height: 38px;
  border-radius: 11px;
  background: linear-gradient(135deg, var(--film), var(--gold));
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--serif-cn);
  font-weight: 700;
  font-size: 17px;
  color: var(--ink);
  box-shadow: 0 4px 18px -2px rgba(196, 111, 63, 0.55);
  transition: transform 0.3s var(--ease);
}

.nav-brand:hover .nav-brand-mk {
  transform: rotate(-5deg) scale(1.08);
}

.nav-brand-text { display: flex; flex-direction: column; }
.nav-brand-title {
  font-family: var(--serif-cn);
  font-size: 18px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--text);
}
.nav-brand-en {
  font-family: var(--serif-en);
  font-style: italic;
  font-size: 13px;
  color: var(--gold);
  margin-top: 2px;
}

.nav-links { display: flex; gap: 36px; }

.nav-link {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-mute);
  cursor: pointer;
  letter-spacing: 0.03em;
  position: relative;
  padding: 6px 0;
  transition: color 0.3s var(--ease);

  &:hover { color: var(--gold); }
  &.active { color: var(--gold-soft); }
}

.nav-link::after {
  content: '';
  position: absolute;
  left: 0;
  bottom: -2px;
  width: 0;
  height: 2px;
  background: linear-gradient(90deg, var(--film), var(--gold));
  border-radius: 1px;
  transition: width 0.4s cubic-bezier(0.22, 0.61, 0.36, 1);
}

.nav-link:hover::after,
.nav-link.active::after {
  width: 100%;
}

.nav-link-dot {
  display: inline-block;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--gold);
  margin-right: 8px;
  opacity: 0;
  transform: scale(0);
  vertical-align: middle;
  transition: all 0.3s var(--ease);
}

.nav-link.active .nav-link-dot {
  opacity: 1;
  transform: scale(1);
}

.nav-cta {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  background: linear-gradient(135deg, var(--gold-soft), var(--gold));
  padding: 10px 24px;
  border-radius: 999px;
  cursor: pointer;
  transition: all 0.3s var(--ease);
  letter-spacing: 0.02em;
  box-shadow: 0 4px 14px -2px rgba(212, 165, 116, 0.4);

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 8px 24px -4px rgba(212, 165, 116, 0.55);
  }
}

/* ========== 通用幕 ========== */
.act {
  position: relative;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

/* ========== 幕1：Hero 开场 ========== */
.hero {
  min-height: 100vh;
  position: relative;
}

.hero-bg {
  position: absolute;
  inset: 0;
  z-index: 1;
  overflow: hidden;
}

/* 关键：:deep() 穿透 uni-image 设置 object-fit 和 Ken Burns */
:deep(.hero-bg-img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
  animation: kenburns 24s var(--ease-slow) infinite alternate;
}

:deep(.hero-bg-img.paused) {
  animation: none;
}

@keyframes kenburns {
  0%   { transform: scale(1.05) translate(0, 0); }
  100% { transform: scale(1.18) translate(-2.5%, -3%); }
}

.hero-bg::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    rgba(26, 20, 16, 0.55) 0%,
    rgba(26, 20, 16, 0.28) 40%,
    rgba(26, 20, 16, 0.78) 75%,
    rgba(26, 20, 16, 0.92) 100%
  );
}

.hero-bg::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 2;
  background: radial-gradient(ellipse at center, transparent 28%, rgba(26, 20, 16, 0.65) 100%);
  pointer-events: none;
}

.grain {
  position: absolute;
  inset: 0;
  z-index: 3;
  pointer-events: none;
  opacity: 0.13;
  mix-blend-mode: overlay;
  background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.75'/%3E%3C/svg%3E");
}

.hero-content {
  position: relative;
  z-index: 4;
  text-align: center;
  padding: 0 24px;
  max-width: 900px;
}

.hero-eyebrow {
  font-family: var(--serif-en);
  font-style: italic;
  font-size: 20px;
  color: var(--gold);
  letter-spacing: 0.12em;
  margin-bottom: 28px;
  opacity: 0;
}

.hero-eyebrow::before,
.hero-eyebrow::after {
  content: '\2014';
  margin: 0 14px;
  opacity: 0.55;
}

.hero-title {
  font-family: var(--serif-cn);
  font-size: clamp(56px, 9vw, 128px);
  font-weight: 700;
  line-height: 1.02;
  letter-spacing: 0.04em;
  color: var(--text);
  text-shadow: 0 8px 48px rgba(0, 0, 0, 0.55);
}

.hero-title-line {
  display: block;
  overflow: hidden;
}

.hero-title-span {
  display: inline-block;
}

.hero-title-gold {
  color: var(--gold);
}

.hero-sub {
  font-family: var(--serif-en);
  font-style: italic;
  font-size: clamp(22px, 2.4vw, 32px);
  color: var(--gold-soft);
  margin-top: 24px;
  opacity: 0;
}

.hero-copy {
  font-size: 15px;
  line-height: 2;
  color: var(--text-mute);
  max-width: 560px;
  margin: 36px auto 0;
  opacity: 0;
}

.hero-actions {
  display: flex;
  gap: 18px;
  justify-content: center;
  margin-top: 44px;
  opacity: 0;
}

.btn-hero {
  font-size: 14px;
  font-weight: 600;
  padding: 16px 38px;
  border-radius: 999px;
  cursor: pointer;
  letter-spacing: 0.04em;
  transition: all 0.3s var(--ease);
  text-align: center;
  user-select: none;

  &.primary {
    background: linear-gradient(135deg, var(--film), var(--gold));
    color: var(--ink);
    box-shadow: 0 12px 32px -8px rgba(196, 111, 63, 0.6);

    &:hover {
      transform: translateY(-2px) scale(1.03);
      box-shadow: 0 18px 44px -8px rgba(196, 111, 63, 0.75);
    }
  }

  &.ghost {
    background: transparent;
    color: var(--text);
    border: 1.5px solid rgba(244, 232, 216, 0.35);

    &:hover {
      border-color: var(--gold);
      color: var(--gold);
      background: rgba(212, 165, 116, 0.08);
    }
  }
}

.scroll-hint {
  position: absolute;
  bottom: 36px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 4;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  color: var(--text-mute);
  font-size: 11px;
  letter-spacing: 0.22em;
  opacity: 0;
}

.scroll-hint-line {
  width: 1px;
  height: 48px;
  background: linear-gradient(180deg, transparent, var(--gold));
  animation: scrollLine 2.2s ease-in-out infinite;
  transform-origin: top;
}

@keyframes scrollLine {
  0%, 100% { transform: scaleY(0.25); }
  50%      { transform: scaleY(1); }
}

/* ========== 幕2：数据足迹（GSAP 横向 pin 滚动） ========== */
.act-data {
  position: relative;
  background: linear-gradient(180deg, var(--ink) 0%, var(--ink-soft) 100%);
  overflow: hidden;
  /* 覆盖 .act 通用类的 flex 布局，让高度由 data-inner(100vh) 决定，确保 pin 尺寸准确 */
  display: block;
  min-height: auto;
}

.data-inner {
  position: relative;
  height: 100vh;
  overflow: hidden;
  display: flex;
  align-items: center;
}

/* pin spacer 不要被子元素撑开 */
.act-data > .data-inner {
  width: 100%;
}

.data-bg-layer {
  position: absolute;
  inset: -15% -8%;
  z-index: 0;
  opacity: 0.5;
  pointer-events: none;
  will-change: transform;

  svg { width: 100%; height: 100%; }
}

/* 通用幕标签/标题（幕2/3/4/5 共用） */
.act-label {
  font-family: var(--serif-en);
  font-style: italic;
  font-size: 16px;
  color: var(--film);
  letter-spacing: 0.15em;
  text-transform: uppercase;
  margin-bottom: 16px;
  display: flex;
  align-items: center;
  gap: 14px;

  &::before {
    content: '';
    width: 40px;
    height: 1px;
    background: var(--film);
  }
}

.act-label-tag {
  font-style: normal;
  font-size: 10px;
  color: var(--text-dim);
  letter-spacing: 0.1em;
  margin-left: 14px;
  padding: 2px 8px;
  border: 1px solid rgba(168, 156, 140, 0.3);
  border-radius: 4px;
  text-transform: none;
}

.act-title {
  font-family: var(--serif-cn);
  font-size: clamp(36px, 5vw, 64px);
  font-weight: 600;
  line-height: 1.15;
  margin-bottom: 56px;
  max-width: 700px;
}

.act-title-em {
  font-family: var(--serif-en);
  font-style: italic;
  color: var(--gold);
  font-weight: 500;
}

/* 横向滚动轨道：总宽度 = panels × 100vw，让 xPercent 一屏一屏移动 */
.data-track {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  height: 100%;
  will-change: transform;
}

.data-panel {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-start;
  height: 100%;
  width: 100vw;
  padding: 0 12vw;
  box-sizing: border-box;
}

/* 面板 0：标题介绍 */
.data-panel-intro {
  max-width: 820px;
}

.data-intro-hint {
  margin-top: 48px;
  font-size: 14px;
  color: var(--text-mute);
  letter-spacing: 0.06em;
  display: flex;
  align-items: center;
  gap: 10px;
  opacity: 0.85;
}

.data-intro-arrow {
  font-size: 20px;
  color: var(--gold);
  animation: arrowSlide 1.8s var(--ease) infinite;
}

@keyframes arrowSlide {
  0%, 100% { transform: translateX(0); opacity: 0.6; }
  50% { transform: translateX(8px); opacity: 1; }
}

/* 面板 1~4：数据卡片 */
.data-panel-num {
  text-align: center;
  align-items: center;
}

.data-panel-index {
  font-family: var(--serif-en);
  font-style: italic;
  font-size: 13px;
  color: var(--text-dim);
  letter-spacing: 0.2em;
  margin-bottom: 40px;
}

.data-panel-num .data-num {
  font-family: var(--serif-en);
  font-size: clamp(80px, 14vw, 200px);
  font-weight: 600;
  line-height: 1;
  color: rgb(111, 101, 90);
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 6px;
  will-change: opacity, transform, color, text-shadow;
  /* 初始灰暗态，GSAP onUpdate 驱动变亮 */
  opacity: 0.22;
  transform: scale(0.86);
  text-shadow: 0 0 8px rgba(212, 165, 116, 0);
}

/* 关键：text-shadow 默认不继承，必须显式 inherit 才能让 GSAP 设在 .data-num
   上的光晕作用到子 <text> 元素的文字上（color 默认继承，显式写也无害） */
.data-panel-num .data-num-text,
.data-panel-num .data-num-unit {
  color: inherit;
  text-shadow: inherit;
}

/* 失焦时 panel 内文字偏暗、下沉；对焦时通过 .focused 联动变亮上浮 */
.data-panel-num .data-panel-index,
.data-panel-num .data-label,
.data-panel-num .data-desc {
  opacity: 0.35;
  transform: translateY(10px);
  transition: opacity 0.6s var(--ease), transform 0.6s var(--ease), color 0.6s var(--ease);
}

.data-panel-num.focused .data-panel-index {
  opacity: 0.9;
  color: var(--gold);
  transform: translateY(0);
}

.data-panel-num.focused .data-label {
  opacity: 1;
  transform: translateY(0);
}

.data-panel-num.focused .data-desc {
  opacity: 0.8;
  transform: translateY(0);
}

.data-panel-num .data-label {
  font-family: var(--serif-cn);
  font-size: clamp(20px, 2.2vw, 28px);
  color: var(--text);
  margin-top: 36px;
  font-weight: 600;
  letter-spacing: 0.04em;
}

.data-panel-num .data-desc {
  font-size: 14px;
  color: var(--text-dim);
  margin-top: 14px;
  line-height: 1.8;
  white-space: pre-line;
  max-width: 360px;
}

/* 贯穿底部的波浪线背景 */
.data-wave-bg {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 200px;
  z-index: 1;
  pointer-events: none;
  opacity: 0.6;
}

.data-wave-bg .wave-svg {
  width: 100%;
  height: 100%;
  overflow: visible;
}

.wave-glow {
  fill: none;
  stroke: var(--gold);
  stroke-width: 10;
  opacity: 0.1;
  filter: blur(8px);
}

.wave-path {
  fill: none;
  stroke: url(#waveGrad);
  stroke-width: 2.5;
  stroke-linecap: round;
  /* 初始隐藏，GSAP 用 getTotalLength() 设置真实 dasharray/dashoffset 驱动绘制 */
  stroke-dasharray: 2000;
  stroke-dashoffset: 2000;
}

/* 横向进度指示器 */
.data-progress-h {
  position: absolute;
  bottom: 28px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 5;
  display: flex;
  gap: 12px;
  padding: 10px 20px;
  background: rgba(26, 20, 16, 0.55);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border-radius: 999px;
  border: 1px solid rgba(196, 111, 63, 0.18);
}

.data-progress-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgba(168, 156, 140, 0.3);
  transition: all 0.4s var(--ease);

  &.on {
    background: var(--gold);
  }

  &.cur {
    width: 24px;
    border-radius: 4px;
    background: linear-gradient(90deg, var(--film), var(--gold));
  }
}

/* ========== 幕3：时光长廊 ========== */
.act-gallery {
  background: var(--ink);
  padding: 140px 48px;
  overflow: hidden;
  display: block;
  min-height: auto;
}

.gallery-wrap { max-width: 1280px; margin: 0 auto; }

.gallery-intro {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 80px;
  align-items: end;
  margin-bottom: 72px;

  .act-title { margin: 0; }
}

.gallery-intro-text {
  font-size: 16px;
  line-height: 2;
  color: var(--text-mute);
  max-width: 480px;
}

.gallery-em {
  font-family: var(--serif-en);
  font-style: italic;
  color: var(--gold);
}

.polaroid-wall {
  position: relative;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 32px;
  padding: 40px 0;
}

.polaroid {
  background: var(--paper);
  padding: 16px 16px 56px;
  box-shadow: 0 20px 50px -12px rgba(0, 0, 0, 0.6);
  transition: transform 0.5s var(--ease), box-shadow 0.5s var(--ease);
  cursor: pointer;
  position: relative;
  opacity: 0;

  &:nth-child(1) { transform: rotate(-3deg); }
  &:nth-child(2) { transform: rotate(2deg); }
  &:nth-child(3) { transform: rotate(-1.5deg); }
  &:nth-child(4) { transform: rotate(2.5deg); }
  &:nth-child(5) { transform: rotate(1.5deg); }
  &:nth-child(6) { transform: rotate(-2deg); }
  &:nth-child(7) { transform: rotate(3deg); }
  &:nth-child(8) { transform: rotate(-2.5deg); }

  &:hover {
    transform: rotate(0) translateY(-14px) scale(1.04) !important;
    box-shadow: 0 38px 72px -12px rgba(0, 0, 0, 0.72);
    z-index: 5;
  }
}

.polaroid-ph {
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 5;
  overflow: hidden;
  background: var(--chestnut);

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    mix-blend-mode: soft-light;
  }

  &.tone-amber::after { background: rgba(212, 165, 116, 0.32); }
  &.tone-film::after { background: rgba(104, 48, 31, 0.28); }
  &.tone-paper::after { background: rgba(244, 232, 216, 0.22); }
  &.tone-sunset::after { background: linear-gradient(145deg, rgba(196, 111, 63, 0.35), rgba(26, 20, 16, 0.12)); }
}

.polaroid-img {
  width: 100%;
  height: 100%;
  background-size: cover;
  background-repeat: no-repeat;
  filter: sepia(0.15) saturate(0.95) contrast(1.02);
  transition: 0.8s var(--ease);
}

.polaroid:hover .polaroid-img {
  filter: sepia(0) saturate(1.05);
  transform: scale(1.06);
}

.polaroid-cap {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: 16px;
  font-family: var(--serif-cn);
  font-size: 14px;
  color: var(--chestnut);
  font-weight: 500;
  text-align: center;
  letter-spacing: 0.04em;
}

.polaroid-cap-small {
  display: block;
  font-family: var(--serif-en);
  font-style: italic;
  font-size: 11px;
  color: var(--text-dim);
  margin-top: 3px;
  font-weight: 400;
}

.polaroid-tape {
  position: absolute;
  top: -12px;
  left: 50%;
  transform: translateX(-50%) rotate(-3deg);
  width: 60px;
  height: 24px;
  background: rgba(212, 165, 116, 0.35);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
}

/* ========== 幕4：蹭饭地图引子 ========== */
.act-map {
  background: linear-gradient(180deg, var(--ink) 0%, var(--chestnut) 100%);
  padding: 140px 48px;
  position: relative;
  overflow: hidden;
  display: block;
  min-height: auto;
}

.map-bg {
  position: absolute;
  inset: 0;
  opacity: 0.15;
  z-index: 0;
  background: radial-gradient(circle at 70% 40%, rgba(196, 111, 63, 0.3), transparent 55%);
}

.map-wrap {
  max-width: 1200px;
  margin: 0 auto;
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 80px;
  align-items: center;
}

.map-text .act-title { margin-bottom: 32px; }

.map-text-p {
  font-size: 16px;
  line-height: 2;
  color: var(--text-mute);
  margin-bottom: 20px;
}

.map-example-note {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--text-mute);
  font-family: var(--serif-cn);
  font-size: 12px;
  letter-spacing: 0.08em;

  &::before {
    content: '';
    width: 18px;
    height: 1px;
    background: var(--film);
  }
}

.map-cities {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin: 32px 0;
}

.map-city {
  font-family: var(--serif-cn);
  font-size: 14px;
  color: var(--gold-soft);
  padding: 8px 18px;
  border: 1px solid rgba(212, 165, 116, 0.3);
  border-radius: 999px;
  background: rgba(212, 165, 116, 0.05);
  transition: all 0.25s var(--ease);

  &:hover {
    border-color: var(--gold);
    background: rgba(212, 165, 116, 0.15);
    transform: translateY(-2px);
  }
}

.map-city-num {
  color: var(--gold);
  font-weight: 600;
}

.map-visual {
  position: relative;
  height: 480px;
  border-radius: 20px;
  overflow: hidden;
  background: radial-gradient(circle at 50% 50%, var(--ink-soft), var(--ink));
  border: 1px solid rgba(196, 111, 63, 0.2);
  box-shadow: 0 30px 80px -20px rgba(0, 0, 0, 0.7);

  svg { width: 100%; height: 100%; }
}

.map-pin {
  position: absolute;
  cursor: pointer;
  transform: translate(-50%, -100%);
  transition: transform 0.3s var(--ease);

  &:hover {
    transform: translate(-50%, -112%) scale(1.1);
  }
}

.map-pin-d {
  width: 14px;
  height: 14px;
  border-radius: 50% 50% 50% 2px;
  background: var(--film);
  transform: rotate(-45deg);
  box-shadow: 0 0 16px var(--film);
  border: 2px solid var(--gold);
}

.map-pin-b {
  position: absolute;
  left: 50%;
  bottom: 22px;
  transform: translateX(-50%);
  background: var(--ink);
  color: var(--gold);
  padding: 4px 12px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  border: 1px solid rgba(212, 165, 116, 0.3);
  font-family: var(--serif-cn);
}

.map-pin.sel .map-pin-d {
  width: 18px;
  height: 18px;
  background: var(--gold);
}

.map-pin.sel .map-pin-b {
  background: var(--gold);
  color: var(--ink);
}

/* ========== 幕5：CTA 召唤 ========== */
.act-cta {
  background: var(--ink);
  padding: 160px 48px;
  position: relative;
  overflow: hidden;
  text-align: center;
  display: block;
  min-height: auto;
}

.cta-bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  opacity: 0.2;
  background-size: cover;
  background-position: center;
  filter: sepia(0.4);

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse at center, transparent 18%, var(--ink) 78%);
  }
}

.cta-wrap {
  position: relative;
  z-index: 1;
  max-width: 760px;
  margin: 0 auto;
}

.cta-label { justify-content: center; }

.cta-title {
  font-family: var(--serif-cn);
  font-size: clamp(40px, 6vw, 80px);
  font-weight: 700;
  line-height: 1.1;
  margin-bottom: 28px;
}

.cta-copy {
  font-size: 17px;
  line-height: 2;
  color: var(--text-mute);
  margin-bottom: 48px;
  font-family: var(--serif-cn);
}

.cta-actions {
  display: flex;
  gap: 18px;
  justify-content: center;
  flex-wrap: wrap;
}

/* ========== 胶片齿孔结尾 ========== */
.film-end {
  height: 32px;
  background: var(--ink);
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 8px;
}

.film-end-hole {
  width: 14px;
  height: 10px;
  background: var(--chestnut);
  border-radius: 2px;
}

.footer {
  background: var(--ink);
  padding: 48px;
  text-align: center;
  border-top: 1px solid rgba(196, 111, 63, 0.15);
}

.footer-quote {
  font-family: var(--serif-en);
  font-style: italic;
  font-size: 14px;
  color: var(--text-dim);
  letter-spacing: 0.04em;
}

.footer-tags {
  margin-top: 16px;
  font-size: 11px;
  color: var(--text-dim);
  letter-spacing: 0.15em;

  text { margin: 0 12px; }
}

/* ========== 滚动揭示 ========== */
.reveal {
  opacity: 0;
  transform: translateY(40px);
  transition: opacity 1s var(--ease), transform 1s var(--ease);

  &.in {
    opacity: 1;
    transform: none;
  }

  &.d1 { transition-delay: 0.1s; }
  &.d2 { transition-delay: 0.2s; }
  &.d3 { transition-delay: 0.3s; }
  &.d4 { transition-delay: 0.4s; }
}

/* ========== 移动端适配 ========== */
@media (max-width: 900px) {
  .nav { padding: 14px 20px; }
  .nav-links { display: none; }
  .nav-brand-en { display: none; }
  .data-panel-intro { width: 86vw; }
  .data-panel-num { width: 80vw; }
  .data-track { padding: 0 8vw; gap: 4vw; }
  .gallery-intro,
  .map-wrap {
    grid-template-columns: 1fr;
    gap: 32px;
  }
  .polaroid-wall { grid-template-columns: repeat(2, 1fr); }
  .act-gallery,
  .act-map,
  .act-cta { padding: 80px 24px; }
}

/* 无障碍降级 */
@media (prefers-reduced-motion: reduce) {
  .immersive * {
    animation: none !important;
    transition-duration: 0.01ms !important;
  }
  .reveal {
    opacity: 1;
    transform: none;
  }
}
</style>
