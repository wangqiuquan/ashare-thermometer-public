import React from 'react';
import type { MarketSnapshot } from '../types';
import { toneColor } from '../format';

interface Props {
  snapshot: MarketSnapshot;
  onJumpTab: (tab: 'thermo' | 'indices' | 'stocks') => void;
}

const VALUE_PILLARS = [
  {
    num: '01',
    title: '买股票就是买公司的一小份股权',
    desc: '不是在猜明天谁来接盘，而是把自己当成这家公司的小股东——如果这家店关门不交易三年，你愿不愿意安心靠它的利润和分红拿回报？',
  },
  {
    num: '02',
    title: '护城河：别人抢不走它的生意吗？',
    desc: '真正的好公司都有深护城河：品牌定价权（如茅台）、网络效应（如腾讯/美团）、稀缺资源特许（如长江电力）、技术与成本壁垒（如宁德时代/北方华创）。',
  },
  {
    num: '03',
    title: '安全边际：再好的东西也别买太贵',
    desc: '好公司买在天价照样亏大钱！巴菲特的老师格雷厄姆说：用 5 毛钱去买值 1 块钱的东西，那 5 毛的折扣就是保护你不犯大错的安全垫。',
  },
  {
    num: '04',
    title: '市场先生：情绪波动是你的朋友',
    desc: '市场每天都会情绪化地报价——冷清时乱甩卖，狂热时乱哄抢。价值投资者利用本看板的温度计：在「偏冷/极寒」慢慢收集筹码，在「过热」克制贪婪。',
  },
];

const UNLISTED_UNICORNS = [
  {
    name: 'DeepSeek（深度求索）',
    area: '开源大模型 / AGI',
    why: '未上市私营企业，普通人无法直接买其股票。',
    proxy: '可关注算力基础设施与AI应用龙头：中际旭创、海光信息、金山办公、腾讯控股',
  },
  {
    name: '宇树科技（Unitree）',
    area: '人形与四足机器人',
    why: '未上市，但代表中国具身智能出海最高热度。',
    proxy: '可关注工控伺服与精密制造龙头：汇川技术、美的集团、立讯精密、比亚迪',
  },
  {
    name: '字节跳动（ByteDance）',
    area: '全球内容社交与 AI',
    why: '全球估值最高未上市科技独角兽之一，普通散户无直接买入通道。',
    proxy: '可关注港股互联网生态龙头对照：腾讯控股、快手、阿里巴巴、美团',
  },
  {
    name: '大疆创新（DJI）',
    area: '全球无人机与影像',
    why: '未上市，全球消费级无人机绝对垄断者。',
    proxy: '可关注全球化智能硬件出海龙头：石头科技、福耀玻璃、小米集团、海康威视',
  },
  {
    name: '华为（Huawei）',
    area: '通信、芯片、智能汽车',
    why: '全员持股未上市，中国硬科技综合实力标杆。',
    proxy: '可关注半导体国产替代与光通信核心：中芯国际、北方华创、中微公司、海光信息',
  },
  {
    name: '智谱 AI / 月之暗面',
    area: '国内头部大模型厂商',
    why: '一级市场估值高且未在主板上市，波动与商业化不确定性较大。',
    proxy: '若想稳健分享 AI 红利，优先观察已有稳定盈利现金流的云与办公龙头（腾讯、金山办公、阿里）',
  },
];

function getAllocations(temp: number) {
  if (temp < 40) {
    return [
      {
        profile: '稳健保守型',
        subtitle: '睡得香最重要，不想看到账户大跌',
        equity: '40%–50%',
        bondCash: '50%–60%',
        mix: '宽基/红利低波 ETF 为主 + 国债/货币基金打底；个股只观察高股息稳健蓝筹（长江电力、中国移动、工商银行等）。',
      },
      {
        profile: '均衡长期型（推荐多数上班族）',
        subtitle: '愿意放 3–5 年，追求稳步跑赢通胀',
        equity: '60%–70%',
        bondCash: '30%–40%',
        mix: '40% 沪深300/中证500/红利指数定投 + 20%–30% 低估高 ROE 白马/港股龙头（分批买，不一把梭哈）+ 30% 固收现金。',
      },
      {
        profile: '进取成长型',
        subtitle: '能承受 30% 左右回撤，想搏更高长期弹性',
        equity: '75%–85%',
        bondCash: '15%–25%',
        mix: '核心仍以低估宽基与白马打底（50%+），拿出 20%–30% 配置「硬科技 + 港股独角兽」，严格控制单只仓位 ≤ 10%。',
      },
    ];
  }
  if (temp < 65) {
    return [
      {
        profile: '稳健保守型',
        subtitle: '市场正常原价，重在控制回撤',
        equity: '30%–40%',
        bondCash: '60%–70%',
        mix: '红利低波与固收现金为主，少量宽基定投，不追热门题材。',
      },
      {
        profile: '均衡长期型',
        subtitle: '安心持有 + 按月纪律定投',
        equity: '50%–60%',
        bondCash: '40%–50%',
        mix: '保留已有的优质便宜仓位，新增资金优先定投分位较低的宽基或等好公司回调。',
      },
      {
        profile: '进取成长型',
        subtitle: '精挑细选，不追高估值',
        equity: '65%–75%',
        bondCash: '25%–35%',
        mix: '聚焦业绩确实增长的龙头，避开「偏贵且无利润」的题材股。',
      },
    ];
  }
  return [
    {
      profile: '稳健保守型',
      subtitle: '市场偏热，保住利润放第一位',
      equity: '15%–25%',
      bondCash: '75%–85%',
      mix: '大幅增加国债与现金比例，耐心等待下一次市场打折。',
    },
    {
      profile: '均衡长期型',
      subtitle: '分批止盈，切忌追高加仓',
      equity: '30%–40%',
      bondCash: '60%–70%',
      mix: '把高估指数与涨幅过大的成长股分批兑现回稳健资产。',
    },
    {
      profile: '进取成长型',
      subtitle: '克制贪婪，留出子弹',
      equity: '45%–55%',
      bondCash: '45%–55%',
      mix: '只保留最核心护城河标的，做好大波动心理准备。',
    },
  ];
}

export function ValueGuideTab({ snapshot, onJumpTab }: Props) {
  const th = snapshot.thermometer;
  const accent = toneColor(th.tone);
  const plans = getAllocations(th.temperature);

  return (
    <div className="tab-stack">
      <section className="card guide-hero">
        <span className="verdict-kicker">给普通投资者的白话指南</span>
        <h2>什么是价值投资？怎么避开亏钱大坑？</h2>
        <p className="guide-lead">
          价值投资不是「只买银行茅台不动」，也不是「跌得多就闭眼抄底」。它最核心的一句话只有 12 个字：
          <strong>用合理或便宜的价格，买真正持续赚钱的好公司。</strong>
        </p>
        <div className="pillars-grid">
          {VALUE_PILLARS.map((p) => (
            <div key={p.num} className="pillar-card">
              <span className="pillar-num mono">{p.num}</span>
              <h3>{p.title}</h3>
              <p>{p.desc}</p>
            </div>
          ))}
        </div>
        <div className="trap-alert">
          <strong>一定要避开两个常见误区：</strong>
          <span>① <strong>「价值陷阱」</strong>：只看 PE 低就买，结果公司生意一年比一年萎缩（越买越便宜、利润越来越少）。</span>
          <span>② <strong>「成长幻觉」</strong>：故事听起来很美（AI/机器人/风口），但价格涨上天、完全没有安全边际，一旦业绩不及预期就会腰斩。</span>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h2>结合今天温度计（<span className="mono" style={{ color: accent }}>{th.temperature.toFixed(1)}° {th.regime}</span>）的配置参考</h2>
            <p className="card-sub">按不同风险承受能力给出的客观教学参考框架（仅作思路启发，不构成买卖指令）</p>
          </div>
          <button type="button" className="btn-outline-guide" onClick={() => onJumpTab('stocks')}>
            去挑优质公司 →
          </button>
        </div>
        <div className="plans-grid">
          {plans.map((pl) => (
            <div key={pl.profile} className="plan-card">
              <div className="plan-head">
                <h3>{pl.profile}</h3>
                <span className="muted-sm">{pl.subtitle}</span>
              </div>
              <div className="plan-ratios">
                <div>
                  <span className="muted-sm">股票/权益参考</span>
                  <strong className="mono" style={{ color: accent }}>{pl.equity}</strong>
                </div>
                <div>
                  <span className="muted-sm">国债/现金参考</span>
                  <strong className="mono">{pl.bondCash}</strong>
                </div>
              </div>
              <p className="plan-mix">{pl.mix}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h2>普通人怎么用这个看板？（四步懒人法）</h2>
            <p className="card-sub">每天或每周只需 3 分钟，不盯盘也能做出理性决策</p>
          </div>
        </div>
        <div className="steps-row">
          <div className="step-box">
            <strong>第 1 步 · 看温度</strong>
            <p>先看「温度与情绪」的 10 秒结论，判断今天整体是打折（偏冷）还是偏贵（偏热），决定要进攻还是防守。</p>
            <button type="button" className="text-link-btn" onClick={() => onJumpTab('thermo')}>去温度计 →</button>
          </div>
          <div className="step-box">
            <strong>第 2 步 · 选指数打底</strong>
            <p>新手优先从「指数估值」挑标着「便宜可定投」的宽基或红利指数（通过 ETF 分批买），比猜个股稳得多。</p>
            <button type="button" className="text-link-btn" onClick={() => onJumpTab('indices')}>去指数表 →</button>
          </div>
          <div className="step-box">
            <strong>第 3 步 · 体检好公司</strong>
            <p>在「优质公司池」里看大白话体检报告：优先关注<strong>「便宜 + 赚钱能力强 + 稳健双增」</strong>的蓝筹白马；硬科技和港股独角兽只放小仓位。</p>
            <button type="button" className="text-link-btn" onClick={() => onJumpTab('stocks')}>去公司池 →</button>
          </div>
          <div className="step-box">
            <strong>第 4 步 · 分批 + 耐心</strong>
            <p>永远不要一次性梭哈全部本金！留足生活应急金，用闲钱按月/分批买、分散行业，让时间和复利帮你赚钱。</p>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h2>为什么「未上市独角兽」没放进股价池？（观察清单）</h2>
            <p className="card-sub">DeepSeek、宇树科技、字节跳动等顶级企业尚未在公开市场上市，普通人无法直接买卖其股票，可关注已上市的核心产业链龙头：</p>
          </div>
        </div>
        <div className="unicorn-grid">
          {UNLISTED_UNICORNS.map((u) => (
            <div key={u.name} className="unicorn-card">
              <div className="unicorn-top">
                <strong>{u.name}</strong>
                <span className="sector-pill">{u.area}</span>
              </div>
              <p className="muted-sm">{u.why}</p>
              <p className="unicorn-proxy">{u.proxy}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
