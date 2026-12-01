const SOURCE_URL = 'https://100bcards.com/';
const AXES = ['体质','智力','幸福','名气','相貌','运气'];
const CATEGORIES = ['科学家','哲学家','国家或政府首脑','将领','大臣','宗教人物','其他历史名人'];
const numberText = new Intl.NumberFormat('zh-CN');
const countryText = new Intl.DisplayNames(['zh-CN'], { type:'region', fallback:'code' });
const sortText = new Intl.Collator('zh-CN', { numeric:true });

function skipTrailingCommas(source){
  let quoted=false, escaped=false, out='';
  for(let i=0;i<source.length;i++){
    const char=source[i];
    if(quoted){
      out+=char;
      if(escaped) escaped=false;
      else if(char==='\\') escaped=true;
      else if(char==='"') quoted=false;
    }else if(char===','){
      let next=i+1;
      while(/\s/.test(source[next]??'')) next++;
      if(source[next]!==']'&&source[next]!=='}') out+=char;
    }else{
      if(char==='"') quoted=true;
      out+=char;
    }
  }
  return out;
}

function readLiteral(source, pattern, required=true){
  const match=pattern.exec(source);
  if(!match){
    if(required) throw new Error('找不到人物数据字段，网站结构可能已变化。');
    return null;
  }
  const start=match.index+match[0].length;
  const stack=[];
  let quoted=false, escaped=false;
  for(let i=start;i<source.length;i++){
    const char=source[i];
    if(quoted){
      if(escaped) escaped=false;
      else if(char==='\\') escaped=true;
      else if(char==='"') quoted=false;
      continue;
    }
    if(char==='"') quoted=true;
    else if(char==='['||char==='{') stack.push(char==='['?']':'}');
    else if(char===']'||char==='}'){
      if(stack.pop()!==char) throw new Error('人物数据括号不匹配。');
      if(!stack.length) return JSON.parse(skipTrailingCommas(source.slice(start,i+1)));
    }
  }
  throw new Error('人物数据不完整。');
}

function constLiteral(source,name,required=true){
  return readLiteral(source,new RegExp('\\bconst\\s+'+name+'\\s*=\\s*(?=[\\[{])'),required);
}

function idDecoder(source){
  if(!/r\[0\]\s*=\s*__u\(r\[0\]\)/.test(source)) return value=>value;
  const layout=source.match(/\(h\s*\^\s*(\d+)\)\s*\*\s*4294967296\s*\+\s*\(\(l\s*\^\s*(0x[\da-f]+|\d+)\)\s*>>>\s*0\)/i);
  if(!layout) throw new Error('网站改变了人物编号格式，无法确认新数据。');
  const high=Number(layout[1]), low=Number(layout[2]);
  return value=>(Math.floor(value/4294967296)^high)*4294967296+((value%4294967296^low)>>>0);
}

function formatYear(year){ return year<1?'公元前 '+(1-year):String(year); }
function dateText(index, month, day){
  if(index===null) return '—';
  const year=Math.floor(index/12);
  return formatYear(year)+(month?'-'+String(month).padStart(2,'0'):'')+(day?'-'+String(day).padStart(2,'0'):'');
}

function normalize(value){ return String(value??'').normalize('NFKC').toLowerCase().trim(); }
function countryName(code){
  const aliases={USN:'北美殖民地',INS:'印度',IND:'印度',POLY:'波利尼西亚'};
  if(!code) return '';
  if(aliases[code]) return aliases[code];
  try{return countryText.of(code)||code;}catch{return code;}
}

function talentTier(rank){
  return rank<=1000?'UR':rank<=100000?'SSR':rank<=10000000?'SR':rank<=1000000000?'R':'N';
}

function parseCatalog(source, supplements={}){
  const raw=constLiteral(source,'HISTORICAL_ROWS_ALL');
  const occupations=constLiteral(source,'HISTORICAL_OCCUPATION_NAMES',false)??[];
  const occupationCodes=constLiteral(source,'HISTORICAL_OCCUPATION_CODES_ALL',false)??[];
  const fame=constLiteral(source,'HISTORICAL_FAME_ORDER_ALL',false)??[];
  const editorial=constLiteral(source,'HISTORICAL_EDITORIAL_TALENTS',false)??{};
  const extra=readLiteral(source,/\bHISTORICAL_ROWS\.push\(\s*(?=\[)/,false);
  if(!Array.isArray(raw)||raw.length<100) throw new Error('下载的数据未通过完整性检查。');
  const decode=idDecoder(source);
  const mapping=new Map(fame.map((value,index)=>[String(decode(value)),index+1]));
  const input=raw.map((row,i)=>[row,decode(row[0]),occupations[occupationCodes[i]]??'']);
  if(extra&&!input.some(item=>item[1]===extra[0])) input.push([extra,extra[0],'MILITARY PERSONNEL']);
  const seen=new Set();
  return input.map(([row,id,occupation])=>{
    if(!Array.isArray(row)||!Number.isSafeInteger(id)||id<1||id>100000000000||typeof row[1]!=='string'||!Number.isSafeInteger(row[4])|| (row[7]!==null&&!Number.isSafeInteger(row[7]))||seen.has(id)) throw new Error('人物编号或生卒数据不符合预期。');
    seen.add(id);
    const [,name,category,title,birth,birthMonth,birthDay,death,deathMonth,place,region,country,female,,qid,,original,looks,happiness]=row;
    const old=supplements[id];
    const cached=old&&old[0]===name&&old[1]===birth&&old[2]===death?old[3]:null;
    const talent=(editorial[id]??[]).filter(value=>Array.isArray(value)&&typeof value[0]==='string'&&Number.isSafeInteger(value[1])&&value[1]>0).map(([label,rank])=>({label,rank,tier:talentTier(rank)})).sort((a,b)=>a.rank-b.rank);
    const record={id:String(id),name,original:original??'',category:CATEGORIES[category]??'',title:title??'',occupation,birth,death,birthText:dateText(birth,birthMonth,birthDay),deathText:dateText(death,deathMonth),place:place??'',region:region??'',country:countryName(country),countryCode:country??'',sex:female?'女':'男',qid:qid??'',fameOrder:mapping.get(String(id))??null,looks:looks??null,happiness:happiness??null,status:death===null?'未进入可抽历史人物表':'历史卡池',lifespan:death===null?null:Math.max(1,death-birth),talent,talentNames:talent.map(item=>item.label).join('、'),talentCount:talent.length,bestTalent:talent[0]?.rank??null,cardTier:cached?.tier??'',cardScore:cached?.score??null,peakRange:cached?.range??''};
    AXES.forEach((_,index)=>{record['peak'+index]=cached?.peaks?.[index]??null;});
    return record;
  });
}

function calendarMonth(year,month){
  if(!Number.isInteger(year)||year===0||Math.abs(year)>100000||!Number.isInteger(month)||month<1||month>12) return null;
  return (year<0?year+1:year)*12+month-1;
}

function parseCalendar(value){
  const match=normalize(value).match(/^(公元前\s*)?(-?\d{1,6})(?:年|[-/])?(\d{1,2})?月?$/);
  if(!match) return null;
  const year=match[1]?-Math.abs(Number(match[2])):Number(match[2]);
  const month=match[3]?Number(match[3]):1;
  const start=calendarMonth(year,month);
  return start===null?null:{start,end:match[3]?start:start+11};
}

function cardSnippet(record,year,month){
  const target=calendarMonth(year,month);
  if(target===null) throw new Error('输入有效的年份和月份。公元前用负数，年份不能是 0。');
  if(record.death===null) throw new Error('这个人没有进入游戏的历史卡池。');
  const age=target-record.birth;
  if(age<0||age>=record.lifespan) throw new Error('所选年月超出了游戏内的生卒范围。');
  const code=[
    '(() => {',
    `  const id = ${Number(record.id)};`,
    `  const targetMonth = ${target};`,
    '  if (!historicalById.has(id)) throw new Error("这版游戏没有该历史人物编号");',
    '  const identity = identityOf(id);',
    '  const age = targetMonth - identity.birthMonth;',
    '  if (age < 0 || age > identity.maxAge) throw new Error("年月超出生卒范围");',
    '  person = snapshot(identity, age);',
    '  return { 姓名: person.name, 年龄月数: person.age };',
    '})()'
  ].join('\n');
  return {age,key:record.id+':'+age,code};
}
