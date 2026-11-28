/* Local comparisons of IMO point forecasts. All times are UTC (Iceland local time). */
(() => {
  'use strict';
  const hourMs=3600000;
  const rad=Math.PI/180;
  const compass=['N','NE','E','SE','S','SW','W','NW'];
  const limits=Object.freeze({cloudPct:50,windMs:10,gustMs:15,precipMm:0.1,maxModelHours:12,horizonHours:48});

  // Solar elevation from solar declination and hour angle (NOAA fractional-year approximation).
  // Positive elevation tests daylight at the station; local terrain may still shade it.
  function daylight(station,date) {
    const year=date.getUTCFullYear(), start=Date.UTC(year,0,1);
    const days=(Date.UTC(year+1,0,1)-start)/86400000;
    const hour=date.getUTCHours()+date.getUTCMinutes()/60;
    const gamma=2*Math.PI/days*((date.getTime()-start)/86400000-0.5);
    const equation=229.18*(0.000075+0.001868*Math.cos(gamma)-0.032077*Math.sin(gamma)
      -0.014615*Math.cos(2*gamma)-0.040849*Math.sin(2*gamma));
    const declination=0.006918-0.399912*Math.cos(gamma)+0.070257*Math.sin(gamma)
      -0.006758*Math.cos(2*gamma)+0.000907*Math.sin(2*gamma)
      -0.002697*Math.cos(3*gamma)+0.00148*Math.sin(3*gamma);
    const hourAngle=(hour*15+equation/4+station.lng-180)*rad;
    const lat=station.lat*rad;
    return Math.sin(lat)*Math.sin(declination)+Math.cos(lat)*Math.cos(declination)*Math.cos(hourAngle)>0;
  }

  function relativePosition(origin,target) {
    const lat1=origin.lat*rad, lat2=target.lat*rad, dl=(target.lng-origin.lng)*rad;
    const a=Math.sin((lat2-lat1)/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dl/2)**2;
    const distanceKm=12742*Math.asin(Math.min(1,Math.sqrt(a)));
    const angle=Math.atan2(Math.sin(dl)*Math.cos(lat2),
      Math.cos(lat1)*Math.sin(lat2)-Math.sin(lat1)*Math.cos(lat2)*Math.cos(dl))/rad;
    return {distanceKm,bearing:distanceKm<1?'HERE':compass[(Math.round(angle/45)+8)%8]};
  }

  function times(stations,now=Date.now()) {
    const found=new Set();
    for (const station of stations) for (const hour of station.hours) {
      const time=Date.parse(hour.time);
      if (time>=now && time<=now+limits.horizonHours*hourMs) found.add(time);
    }
    return [...found].sort((a,b)=>a-b).map(ms=>new Date(ms).toISOString());
  }

  function status(station,hour,date,now) {
    if (!hour) return 'missing';
    const analysis=Date.parse(station.analysisAt);
    if (!Number.isFinite(analysis) || analysis>now || now-analysis>limits.maxModelHours*hourMs ||
        date.getTime()<now || date.getTime()>now+limits.horizonHours*hourMs) return 'stale';
    if (hour.windMs>=limits.windMs || (hour.gustMs!=null && hour.gustMs>=limits.gustMs)) return 'wind';
    if (hour.precipMm>limits.precipMm) return 'wet';
    if (![hour.cloudPct,hour.windMs,hour.precipMm].every(Number.isFinite)) return 'missing';
    if (!daylight(station,date)) return 'dark';
    const sky=(hour.symbol || '').trim().toLowerCase();
    if (!sky) return 'missing';
    if (/rain|drizzle|shower/.test(sky)) return 'wet';
    if (/cloudy|overcast/.test(sky) && !/^partly cloudy$/.test(sky)) return 'cloudy';
    if (!['clear','clear sky','fair','mostly clear','partly cloudy','sunny','mostly sunny'].includes(sky)) return 'adverse';
    if (hour.cloudPct>limits.cloudPct) return 'cloudy';
    return station.regionId==='highlands' || station.routeReference?'reference':'candidate';
  }

  function compare({stations,origin,time,radiusKm,now=Date.now()}) {
    const date=new Date(time);
    if (!Number.isFinite(date.getTime()) || !Number.isFinite(origin?.lat) || !Number.isFinite(origin?.lng)) return [];
    const rows=[];
    for (const station of stations) {
      if (!Number.isFinite(station.lat) || !Number.isFinite(station.lng)) continue;
      const position=relativePosition(origin,station);
      if (position.distanceKm>radiusKm) continue;
      const hour=station.hours.find(h=>Date.parse(h.time)===date.getTime()) || null;
      rows.push({station,hour,...position,status:status(station,hour,date,now)});
    }
    return rows.sort((a,b)=>{
      if (a.status==='candidate' && b.status==='candidate') {
        return a.hour.cloudPct-b.hour.cloudPct || a.distanceKm-b.distanceKm;
      }
      return Number(b.status==='candidate')-Number(a.status==='candidate') || a.distanceKm-b.distanceKm;
    });
  }
  window.ICELAND_WEATHER_PLAN={limits,times,compare,relativePosition};
})();
