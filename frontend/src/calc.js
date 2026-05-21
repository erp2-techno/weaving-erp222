export function genLot(pfx) { const yr=new Date().getFullYear(); return `${pfx}-${yr}-${Math.floor(Math.random()*9000)+1000}` }
export const autoLotDisplay = pfx => `${pfx}-${new Date().getFullYear()}-XXXX`
export const calcWarp = ({widthInch,epi,warpDenier,orderQtyM,wastage_pct=3,warping_capacity=1650}) => {
  const totalEnds=Math.round(widthInch*epi), warpingBeams=Math.ceil(totalEnds/warping_capacity)
  const gramsPerMeter=(totalEnds*warpDenier)/9000, totalLength=orderQtyM*(1+wastage_pct/100)
  return {totalEnds,warpingBeams,gramsPerMeter,totalLength,totalWarpKg:(gramsPerMeter*totalLength)/1000}
}
export const calcWeft = ({widthInch,ppm,weftDenier,orderQtyM}) => {
  const widthM=widthInch*0.0254, gramsPerMeter=(ppm*widthM*weftDenier)/9000
  return {gramsPerMeter,totalWeftKg:(gramsPerMeter*orderQtyM)/1000}
}
export const calcGSM = ({dryWeightKg,rollMetres,widthInch}) => Math.round((dryWeightKg*1000)/(rollMetres*widthInch*0.0254))
export const calcDryWeight = w => +(w/1.004).toFixed(3)
export const fmt = (n,d=2) => (n===null||n===undefined||isNaN(n)?'—':Number(n).toLocaleString('en-IN',{minimumFractionDigits:d,maximumFractionDigits:d}))
export const fmtRs = n => '₹'+fmt(n,2)
export const today = () => new Date().toISOString().split('T')[0]
