/**
 * Demo7「isometric-city 复刻」的城市清单：抓取 OSM 与生成数据都用这一份配置。
 *
 * origin  = isometric-city places.ts 里该区域的 ENU 原点（瓦片永远以它为基准，不能改）；
 * center  = 该城市在网站上的默认视图中心（City.center）；
 * widthM  = 默认视图宽度（City.widthM）；
 * heading = 相机罗盘朝向（Region.headingDeg）；
 * radiusM = 抓取 OSM 的半径（略大于视图半宽/半高，留出平移余量）。
 */
module.exports = [
  {
    id: "tel-aviv-yafo", title: "Tel Aviv-Yafo", region: "israel-center",
    origin: { lat: 32.0778, lon: 34.774 }, center: { lat: 32.0745, lon: 34.781 },
    widthM: 5200, headingDeg: 340, style: "tel-aviv-yafo", radiusM: 3400, grid: 3, defaultFlat: true, seaSign: -1,
  },
  {
    id: "stuttgart", title: "Stuttgart", region: "stuttgart",
    origin: { lat: 48.7784, lon: 9.18 }, center: { lat: 48.7784, lon: 9.18 },
    widthM: 3000, headingDeg: 257, style: "stuttgart", radiusM: 3200, grid: 3,
  },
  {
    id: "bratislava", title: "Bratislava", region: "bratislava",
    origin: { lat: 48.14361, lon: 17.10972 }, center: { lat: 48.14361, lon: 17.10972 },
    widthM: 3000, headingDeg: 20, style: "bratislava", radiusM: 3200, grid: 3,
  },
  {
    id: "zagreb", title: "Zagreb", region: "zagreb",
    origin: { lat: 45.81316, lon: 15.97722 }, center: { lat: 45.8131, lon: 15.9772 },
    widthM: 3000, headingDeg: 330, style: "zagreb", radiusM: 2600, grid: 2,
  },
  {
    id: "wieliczka", title: "Wieliczka", region: "wieliczka",
    origin: { lat: 49.98236, lon: 20.06018 }, center: { lat: 49.9825, lon: 20.0585 },
    widthM: 2000, headingDeg: 330, style: "poland", radiusM: 2200, grid: 2,
  },
  {
    id: "krakow", title: "Kraków", region: "wieliczka",
    origin: { lat: 49.98236, lon: 20.06018 }, center: { lat: 50.0585, lon: 19.9365 },
    widthM: 1600, headingDeg: 330, style: "poland", radiusM: 2200, grid: 2,
  },
];
