import {authenticatedAccount} from './hosted-testnet/xaman.mjs';
export const REVEAL_AT = Date.parse('2027-02-01T00:00:00Z');
export const HIDDEN_ROOT = 'bafybeia6ru6nvpgyzbab7gnp4ne7l7652s4q5mk4cvqh7evump5ifcf7eu';
function publishedRoot(root) {
  return typeof root === 'string' && /^bafybei[a-z2-7]{52}$/.test(root) && root !== HIDDEN_ROOT;
}
export function mintMetadata(slot, time, finalRoot) {
  if (!Number.isSafeInteger(slot) || slot < 0 || slot >= 10000 || !Number.isFinite(time))
    throw Error('Invalid mint slot or ledger time');
  const revealed = time >= REVEAL_AT;
  if (revealed && !publishedRoot(finalRoot)) throw Error('Verified reveal metadata is required');
  const root = revealed ? finalRoot : HIDDEN_ROOT;
  return {flags:revealed ? 8 : 24,uri:'ipfs://'+root+'/'+String(slot).padStart(4,'0')+'.json'};
}
export function eligibleMetadata(flags,uri,origin,time,finalRoot) {
  let prefixes=[];
  if (flags === 24) prefixes=['ipfs://'+HIDDEN_ROOT+'/'];
  if (flags === 8) prefixes=[origin+'/xrpl/metadata/'];
  if ((flags === 8 || flags === 24) && time >= REVEAL_AT && publishedRoot(finalRoot))
    prefixes.push('ipfs://'+finalRoot+'/');
  return prefixes.some(prefix => uri.startsWith(prefix) && /^\d{4}\.json$/.test(uri.slice(prefix.length)));
}
export const HOLDER_PRICE = '10000000';
export const PUBLIC_PRICE = '35000000';
export const validMintPrice = price => price === HOLDER_PRICE || price === PUBLIC_PRICE;

function pixelCollection(env, networkName) {
  const prefix = 'PIXEL_' + networkName.toUpperCase();
  const issuer = env[prefix+'_ISSUER'], taxon = env[prefix+'_TAXON'];
  if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(issuer ?? '') ||
      !/^(0|[1-9]\d{0,9})$/.test(taxon ?? '') || Number(taxon) > 0xffffffff) return null;
  if (Number(taxon) === TAXON && issuer === (networkName === 'Mainnet' ? OWNER : env.TEST_ISSUER)) return null;
  return {issuer, taxon:Number(taxon)};
}

export async function primaryMintPrice(env, networkName, buyer, ledger, fetchPage) {
  const collection = pixelCollection(env, networkName);
  if (!collection) throw Error('Pixel CoolBears collection is not configured');
  const seen = new Set();
  let marker;
  do {
    const page = await fetchPage({account:buyer, ledger_hash:ledger.hash, limit:400, marker});
    if (page.validated !== true || page.account !== buyer || page.ledger_hash !== ledger.hash ||
        !Array.isArray(page.account_nfts)) throw Error('Unconfirmed Pixel ownership');
    if (!page.account_nfts.every(n => n && typeof n.Issuer === 'string' && Number.isInteger(n.NFTokenTaxon)))
      throw Error('Incomplete NFT data');
    if (page.account_nfts.some(n => n.Issuer === collection.issuer && n.NFTokenTaxon === collection.taxon))
      return HOLDER_PRICE;
    marker = page.marker;
    if (marker !== undefined) {
      const key = JSON.stringify(marker);
      if (!marker || seen.has(key)) throw Error('Invalid ownership pagination');
      seen.add(key);
    }
  } while (marker !== undefined);
  return PUBLIC_PRICE;
}
export const TAXON = 20270201;
export const OWNER = 'ra7rAR24tKDsbmaJmikRjgCpoPZtFHsaJr';
const ID = /^[A-F0-9]{64}$/;
const internalOrigin = 'https://private.invalid/internal/';
const encoder = new TextEncoder();
const publicFiles = new Map([
  ['/', ['home.html', 'text/html; charset=utf-8']],
  ['/assets/brand/gallery-20261003.png',['gallery.png','image/png']],
  ['/assets/brand/hero-20261003.png',['hero.png','image/png']],
  ['/xrpl/', ['home.html', 'text/html; charset=utf-8']],
  ['/xrpl/site.css', ['site.css', 'text/css']],
  ['/xrpl/rarity.mjs', ['rarity.mjs', 'text/javascript']],
  ['/xrpl/xaman.mjs', ['xaman.mjs', 'text/javascript']],
  ...['walletconnect.mjs','reservation-envelope.mjs','walletconnect-sdk.mjs'].map(name=>['/xrpl/'+name,[name,'text/javascript']]),
  ['/xrpl/app.js', ['app.js', 'text/javascript']],
  ['/xrpl/wallet.js', ['wallet.js', 'text/javascript']],
  ['/xrpl/crossmark.js', ['crossmark.js','text/javascript']],
  ['/xrpl/translations.mjs', ['translations.mjs','text/javascript']],
  ['/xrpl/hero.png',['hero.png','image/png']],
  ['/xrpl/brand-logo.png',['brand-logo.png','image/png']],
  ['/xrpl/cover.gif', ['cover.gif', 'image/gif']],
  ['/xrpl/logo.png', ['logo.png', 'image/png']],
  ['/privacy.html', ['privacy.html', 'text/html; charset=utf-8']],
  ['/terms.html', ['terms.html', 'text/html; charset=utf-8']]
]);
const security = {'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' https://oauth2.xumm.app https://xumm.app; frame-ancestors 'none'; base-uri 'none'"};

function response(data, type, status = 200) {
  return new Response(data, {status, headers:{...security,'Content-Type':type,'Cache-Control':'no-store'}});
}
const json = (data, status) => response(JSON.stringify(data),'application/json',status);

function siteEnvironment(host, env) {
  if (host === 'coolbears-nfts.com' || host === 'www.coolbears-nfts.com')
    return {...env, NETWORK:'mainnet', SALES_OPEN:'no', METADATA_ORIGIN:'https://coolbears-nfts.com'};
  return env;
}
function network(env) {
  if (env.NETWORK === 'testnet' && env.TEST_ISSUER && env.TEST_ISSUER !== OWNER)
    return {name:'Testnet', issuer:env.TEST_ISSUER, id:1, rpc:'https://s.altnet.rippletest.net:51234/'};
  if (env.NETWORK === 'mainnet')
    return {name:'Mainnet', issuer:OWNER, id:0, rpc:'https://s1.ripple.com:51234/'};
  throw Error('Network is not configured');
}
async function rpc(net, method, params) {
  const r = await fetch(net.rpc,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({method,params:[{api_version:2,...params}]}),signal:AbortSignal.timeout(16000)});
  if (!r.ok) throw Error('Ledger unavailable');
  const {result} = await r.json();
  if (!result || result.status === 'error') {
    if (method==='tx' && result?.error==='txnNotFound') return result;
    if (method==='ledger_entry' && result?.error==='entryNotFound') return null;
    throw Error('Ledger request failed');
  }
  return result;
}
async function snapshot(net) {
  const {info} = await rpc(net,'server_info',{});
  if (info.network_id !== net.id || !ID.test(info.validated_ledger?.hash) ||
      info.validated_ledger.age > 30) throw Error('Unconfirmed ledger');
  return {...info.validated_ledger,completeLedgers:info.complete_ledgers};
}
async function objects(net, method, options, ledger, check) {
  let marker;
  const seen = new Set();
  do {
    const page=await rpc(net,method,{account:net.issuer,ledger_hash:ledger.hash,limit:400,...options,marker});
    if (!page.validated || page.ledger_hash !== ledger.hash) throw Error('Inconsistent ledger');
    const found=check(page);
    if (found) return found;
    marker=page.marker;
    if (marker && seen.has(JSON.stringify(marker))) throw Error('Invalid pagination');
    seen.add(JSON.stringify(marker));
  } while (marker);
}
function eligible(offer, net, buyer, closeTime, price) {
  return offer?.LedgerEntryType === 'NFTokenOffer' && offer.Owner === net.issuer &&
    (offer.Flags & 1) === 1 && offer.Amount === price && offer.Destination === buyer &&
    (!offer.Expiration || offer.Expiration > closeTime + 60) && ID.test(offer.NFTokenID) && ID.test(offer.index);
}
function decodeURI(hex) {
  if (!/^(?:[0-9a-fA-F]{2}){1,256}$/.test(hex)) return '';
  return new TextDecoder().decode(Uint8Array.from(hex.match(/../g),c=>parseInt(c,16)));
}
async function quote(net, buyer, origin, wanted, finalRoot, count, env) {
  const ledger=await snapshot(net);
  const l=await rpc(net,'ledger',{ledger_hash:ledger.hash,transactions:false});
  if (!l.validated || l.ledger.ledger_hash!==ledger.hash) throw Error('Invalid ledger');
  const close=l.ledger.close_time;
  const price=await primaryMintPrice(env,net.name,buyer,ledger,params=>rpc(net,'account_nfts',params));
  const selection = [];
  if (wanted) {
    const result=await rpc(net,'ledger_entry',{index:wanted,ledger_hash:ledger.hash});
    if (!result || !result.validated || result.ledger_hash!==ledger.hash) return null;
    const row={...result.node,index:wanted};
    if (eligible(row,net,buyer,close,price)) selection.push(row);
  } else {
    await objects(net,'account_objects',{type:'nft_offer'},ledger,page=>{
      for (const row of page.account_objects) if (eligible(row,net,buyer,close,price)) selection.push(row);
      return false;
    });
  }
  if (!selection.length) return null;
  const offers=new Map(selection.map(row=>[row.NFTokenID,row]));
  const rows = [];
  await objects(net,'account_nfts',{},ledger,page=>{
    for (const token of page.account_nfts) {
      const offer=offers.get(token.NFTokenID);
      if (!offer || token.Issuer!==net.issuer || token.NFTokenTaxon!==TAXON || token.TransferFee!==7000) continue;
      const uri=decodeURI(token.URI);
      if (!eligibleMetadata(token.Flags,uri,origin,(close+946684800)*1000,finalRoot)) continue;
      rows.push({id:offer.index,token:token.NFTokenID,price:offer.Amount,ledger:ledger.seq,validThrough:ledger.seq+15});
      offers.delete(token.NFTokenID);
      if (rows.length === count) return true;
    }
  });
  if (rows.length !== count) return null;
  if (count === 1) return rows[0];
  const account = await rpc(net,'account_info',{account:buyer,ledger_hash:ledger.hash});
  if (!account.validated || account.ledger_hash!==ledger.hash || account.account_data?.Account!==buyer)
    throw Error('Unverified buyer account');
  const sequence = account.account_data.Sequence;
  const feeInfo = await rpc(net,'fee',{});
  const unit = Number(feeInfo.drops.open_ledger_fee);
  if (!Number.isSafeInteger(sequence) || sequence<1 || sequence+count>0xffffffff ||
      !Number.isSafeInteger(unit) || unit<1 || unit>100) throw Error('Batch is temporarily unavailable');
  return {offers:rows,sequence,fee:String((count+2)*unit),validThrough:ledger.seq+15};
}
async function receipt(net, hash, offer, buyer, last) {
  const tx=await rpc(net,'tx',{transaction:hash,binary:false});
  if (tx.error==='txnNotFound' && Number.isSafeInteger(last) && last>=16)
    return reconcile(net,buyer,offer,last,hash);
  return transactionReceipt(net,tx,hash,offer,buyer);
}
function transactionReceipt(net,tx,hash,offer,buyer) {
  if (!tx.validated) return json({state:'pending'},202);
  const body=tx.tx_json;
  if (tx.hash!==hash || body?.TransactionType!=='NFTokenAcceptOffer' || body.Account!==buyer ||
      body.NFTokenSellOffer!==offer || body.NFTokenBuyOffer || body.NFTokenBrokerFee) return json({state:'mismatch'},409);
  if (tx.meta.TransactionResult!=='tesSUCCESS') return json({state:'failed',result:tx.meta.TransactionResult},409);
  const sale=tx.meta.AffectedNodes.find(n=>n.DeletedNode?.LedgerIndex===offer)?.DeletedNode;
  if (!sale || sale.LedgerEntryType!=='NFTokenOffer' || sale.FinalFields.Owner!==net.issuer ||
      !validMintPrice(sale.FinalFields.Amount) || (sale.FinalFields.Destination && sale.FinalFields.Destination!==buyer) || !(sale.FinalFields.Flags&1)) return json({state:'mismatch'},409);
  return json({state:'complete',hash,token:sale.FinalFields.NFTokenID,ledger:tx.ledger_index});
}
async function reconcile(net,buyer,offer,last,missingHash) {
  if (!Number.isSafeInteger(last) || last < 16) return json({error:'Invalid ledger window'},400);
  const ledger=await snapshot(net);
  if (last>ledger.seq+16) return json({error:'Invalid ledger window'},400);
  const min=last-15, max=Math.min(last,ledger.seq);
  if (max<min) return json({state:'pending'},202);
  if (missingHash) {
    if (ledger.seq<last) return json({state:'pending'},202);
    const result=await rpc(net,'tx',{transaction:missingHash,binary:false,min_ledger:min,max_ledger:last});
    if (result.error!=='txnNotFound') return transactionReceipt(net,result,missingHash,offer,buyer);
    if (result.searched_all!==true) return json({state:'pending'},202);
  }
  const seen=new Set();
  let marker;
  do {
    const page=await rpc(net,'account_tx',{account:buyer,ledger_index_min:min,ledger_index_max:max,
      forward:true,limit:200,marker});
    if (page.validated!==true || !Number.isSafeInteger(page.ledger_index_min) || !Number.isSafeInteger(page.ledger_index_max)
        || page.ledger_index_min>min || page.ledger_index_max<max)
      return json({state:'pending'},202);
    for (const item of page.transactions) {
      if (item.tx_json?.Account!==buyer || item.tx_json?.NFTokenSellOffer!==offer) continue;
      if (!item.meta?.TransactionResult) return json({state:'pending'},202);
      if (item.meta.TransactionResult==='tesSUCCESS') {
        if (!ID.test(item.hash)) return json({state:'pending'},202);
        return receipt(net,item.hash,offer,buyer);
      }
    }
    marker=page.marker;
    if (marker) {
      const cursor=JSON.stringify(marker);
      if (seen.has(cursor)) return json({state:'pending'},202);
      seen.add(cursor);
    }
  } while (marker);
  // account_tx may return an empty page even when the server has a gap in its history.
  const covered=ledger.completeLedgers?.split(',').some(range=>{
    const [first,end=first]=range.split('-').map(Number);
    return first>0 && first<=min && end>=last;
  });
  return ledger.seq>=last && covered ? json({state:'expired'}) : json({state:'pending'},202);
}
// A successful outer Batch alone does not prove that its inner purchases happened.
async function batchReceipt(net,buyer,offers,sequence,last,expectedHash) {
  const ledger=await snapshot(net), min=last-15, max=Math.min(last,ledger.seq);
  const pending=()=>json({state:'pending'},202);
  if (last>ledger.seq+16) return json({error:'Invalid ledger window'},400);
  if (max<min) return pending();
  const covered=ledger.completeLedgers?.split(',').some(range=>{
    const [first,end=first]=range.split('-').map(Number);
    return first>0 && first<=min && end>=max;
  });
  let parent, marker;
  const children=[], seen=new Set();
  do {
    const page=await rpc(net,'account_tx',{account:buyer,ledger_index_min:min,ledger_index_max:max,forward:true,limit:200,marker});
    if (page.validated!==true || !(page.ledger_index_min<=min && page.ledger_index_max>=max) ||
        !Array.isArray(page.transactions)) return pending();
    for (const item of page.transactions) {
      const tx=item.tx_json;
      if (!tx || tx.Account!==buyer || item.ledger_index<min || item.ledger_index>max) continue;
      if (tx.TransactionType==='Batch' && tx.Sequence===sequence && tx.LastLedgerSequence===last &&
          [65536,0x80010000].includes(tx.Flags) &&
          ID.test(item.hash) &&
          tx.RawTransactions?.length===offers.length && tx.RawTransactions.every(({RawTransaction:t},i)=>
            t?.TransactionType==='NFTokenAcceptOffer' && t.Account===buyer && t.NFTokenSellOffer===offers[i] &&
            t.Sequence===sequence+i+1 && !t.NFTokenBuyOffer && !t.NFTokenBrokerFee)) parent=item;
      if (item.meta?.ParentBatchID && offers.includes(tx.NFTokenSellOffer)) children.push(item);
    }
    marker=page.marker;
    if (marker) {
      const cursor=JSON.stringify(marker);if (seen.has(cursor)) return pending();
      seen.add(cursor);
    }
  } while (marker);
  if (!parent) return ledger.seq>=last && covered ? json({state:'expired'}) : pending();
  if (expectedHash && expectedHash!==parent.hash) return json({state:'mismatch'},409);
  if (!parent.meta?.TransactionResult || !Number.isSafeInteger(parent.ledger_index)) return pending();
  if (parent.meta.TransactionResult!=='tesSUCCESS') return json({state:'failed'});
  const members=children.filter(c=>c.meta.ParentBatchID===parent.hash && c.ledger_index===parent.ledger_index);
  if (members.length===0 && covered) return json({state:'failed'});
  if (members.length!==offers.length) return pending();
  const tokens=new Set();
  for (const offer of offers) {
    const item=members.find(c=>c.tx_json.NFTokenSellOffer===offer);
    if (!item || !ID.test(item.hash)) return pending();
    const proof=await transactionReceipt(net,{...item,validated:true},item.hash,offer,buyer).json();
    if (proof.state!=='complete' || !ID.test(proof.token) || tokens.has(proof.token))
      return json({state:'mismatch'},409);
    tokens.add(proof.token);
  }
  return json({state:'complete',hash:parent.hash,ledger:parent.ledger_index,count:tokens.size});
}
async function openAsset(env,label,bytes) {
  const raw=Uint8Array.from(atob(env.ASSET_KEY),x=>x.charCodeAt(0));
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
  const data=new Uint8Array(bytes);
  return crypto.subtle.decrypt({name:'AES-GCM',iv:data.subarray(0,12),additionalData:encoder.encode(label)},key,data.subarray(12));
}
async function retrieve(env, file, headers={}) {
  return env.ASSETS.fetch(new Request(internalOrigin+file,{headers}));
}
async function artwork(env, slot, entry) {
  const start=entry.offset, end=start+entry.length-1;
  const name='p'+String(Math.floor(Number(slot)/10)).padStart(3,'0')+'.bin';
  const asset=await retrieve(env,name,{Range:'bytes='+start+'-'+end});
  if (!asset.ok) throw Error('Artwork unavailable');
  let bytes=new Uint8Array(await asset.arrayBuffer());
  if (asset.status===206) {
    const range=asset.headers.get('Content-Range') || '';
    if (!range.startsWith('bytes '+start+'-'+end+'/')) throw Error('Wrong image range');
  } else if (asset.status===200) bytes=bytes.subarray(start,end+1);
  if (bytes.length!==entry.length) throw Error('Incomplete image');
  return openAsset(env,'art/'+slot,bytes);
}
async function readRanking(env) {
  const name='leaders.bin', asset=await retrieve(env,name);
  if (asset.status!==200) throw Error('Ranking unavailable');
  const rows=JSON.parse(new TextDecoder().decode(await openAsset(env,name,await asset.arrayBuffer())));
  if (!Array.isArray(rows) || rows.length!==50 || new Set(rows.map(row=>row.slot)).size!==50 ||
      !rows.every((row,i)=>row.rank===i+1 && /^\d{4}$/.test(row.slot) && typeof row.score==='string'))
    throw Error('Invalid ranking');
  return rows;
}
async function metadata(env,path,origin,now) {
  const match=/^\/xrpl\/(metadata|art)\/(\d{4})\.(json|png)$/.exec(path);
  if (!match || (match[1]==='art')!==(match[3]==='png')) return response('','text/plain',404);
  const [,kind,slot]=match;
  if (now < REVEAL_AT) {
    if (kind==='art') return response('','text/plain',404);
    return json({name:'CoolBears #'+slot+' — Hidden Bear',description:'Your CoolBear is hiding.',image:origin+'/xrpl/cover.gif'});
  }
  const shard='m'+slot.slice(0,2)+'.json';
  const asset=await retrieve(env,shard);
  if (asset.status!==200) throw Error('Metadata unavailable');
  const rows=JSON.parse(new TextDecoder().decode(await openAsset(env,shard,await asset.arrayBuffer())));
  const row=rows[Number(slot.slice(2))];
  if (kind==='art') return response(await artwork(env,slot,row),'image/png');
  if (!row.rarity || !Number.isInteger(row.rarity.rank) || row.rarity.rank<1 || row.rarity.rank>10000) throw Error('Rarity unavailable');
  const image=origin+'/xrpl/art/'+slot+'.png';
  return json({name:row.name,description:row.description,attributes:row.attributes,image,
    external_url:origin+'/xrpl/?slot='+slot+'#rarity',properties:{category:'image',files:[{uri:image,type:'image/png'}],
      collection_size:10000,top_percent:row.rarity.rank/100,rarity:row.rarity}});
}
function ownerSigningReady(env) {
  return Boolean(env.XAMAN_CLIENT_ID && env.XAMAN_DELEGATION_API_KEY && env.XAMAN_API_SECRET &&
    env.XAMAN_DELEGATION_API_KEY !== env.XAMAN_CLIENT_ID);
}
async function ownerStatus(env) {
  const tx = await (await retrieve(env,'authorize.json')).json();
  const net = network(env);
  const ledger = await snapshot(net);
  if (!Number.isSafeInteger(ledger.seq) || tx.Account !== net.issuer) throw Error('Issuer configuration mismatch');
  const entry = await objects(net,'account_objects',{type:'delegate'},ledger,page =>
    page.account_objects.find(item => item.Account === tx.Account && item.Authorize === tx.Authorize));
  const granted = entry ? entry.Permissions.map(p => p.Permission.PermissionValue).sort() : [];
  const expected = tx.Permissions.map(p => p.Permission.PermissionValue).sort();
  let state = 'absent';
  if (entry) {
    state = 'different';
    if (JSON.stringify(granted) === JSON.stringify(expected)) state = 'active';
    else if (JSON.stringify(granted) === JSON.stringify(['NFTokenCreateOffer','NFTokenMint'])) state = 'upgrade';
  }
  return {state,ledger:ledger.seq,tx,signingReady:ownerSigningReady(env)};
}

async function createOwnerRequest(request,env) {
  const origin = request.headers.get('Origin');
  const sameSite = (!origin || origin === 'null') && request.headers.get('Sec-Fetch-Site') === 'same-origin';
  if (origin !== 'https://coolbears-nfts.com' && !sameSite)
    return json({error:'Запрос должен исходить со страницы владельца CoolBears.'},403);
  // An empty POST can arrive as a stream at the edge. Never accept transaction input.
  if (request.body) {
    const reader = request.body.getReader();
    const first = await reader.read();
    if (!first.done) {
      await reader.cancel();
      return json({error:'Параметры транзакции определяет сервер.'},400);
    }
  }
  const auth = request.headers.get('Authorization');
  if (!auth) return json({error:'Войди через Xaman кошельком эмитента.'},401);
  if (!ownerSigningReady(env))
    return json({error:'На сервере CoolBears требуется настроить отдельное серверное приложение Xaman для делегирования.'},503);
  if (!await authenticatedAccount(auth,env.XAMAN_CLIENT_ID,OWNER,'MAINNET'))
    return json({error:'Войди через Xaman кошельком эмитента в основной сети.'},401);
  const {state,ledger,tx} = await ownerStatus(env);
  if (state !== 'absent' && state !== 'upgrade') return json({state},409);
  const back = 'https://coolbears-nfts.com/xrpl/owner/';
  const upstream = await fetch('https://xumm.app/api/v1/platform/payload',{
    method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),
    headers:{'X-API-Key':env.XAMAN_DELEGATION_API_KEY,'X-API-Secret':env.XAMAN_API_SECRET,'Content-Type':'application/json'},
    body:JSON.stringify({txjson:{...tx,Fee:'12',LastLedgerSequence:ledger+70},
      options:{submit:true,expire:3,force_network:'MAINNET',signers:[OWNER],return_url:{web:back,app:back}}})
  });
  const data = await upstream.json().catch(() => null);
  if (!upstream.ok || data?.error || !data?.uuid || typeof data.next?.always !== 'string') {
    const code = String(data?.error?.code ?? '');
    return json({error:'Xaman отклонил серверный запрос. HTTP ' + upstream.status +
      (/^\d{1,8}$/.test(code) ? ' · код '+code : '')},502);
  }
  return json({id:data.uuid,url:data.next.always});
}

export async function handle(request,env,now=Date.now()) {
  const url=new URL(request.url), path=url.pathname;
  env=siteEnvironment(url.hostname,env);
  const ownerSign = url.origin === 'https://coolbears-nfts.com' && path === '/xrpl/owner/sign';
  if (ownerSign ? request.method !== 'POST' : !['GET','HEAD'].includes(request.method)) return response('','text/plain',405);
  if (url.hostname==='coolbears-nfts.com' && path==='/.well-known/xrp-ledger.toml') {
    const issuerFile='[[ACCOUNTS]]\naddress = "'+OWNER+'"\nnetwork = "main"\ndesc = "CoolBears NFTs issuer"\n';
    return new Response(request.method==='HEAD'?null:issuerFile,{headers:{
      ...security,'Content-Type':'application/toml; charset=utf-8','Access-Control-Allow-Origin':'*',
      'Cache-Control':'public, max-age=300'
    }});
  }
  try {
    let result;
    if (path==='/xrpl') return new Response(null,{status:302,headers:{Location:'/xrpl/','Cache-Control':'no-store'}});
    const ownerHost = url.hostname === 'coolbears-nfts.com';
    const ownerCallback = path === '/xrpl/' && (url.searchParams.has('code') || url.searchParams.has('error'))
      && /^issuer-[A-Za-z0-9_-]{43}$/.test(url.searchParams.get('state') || '');
    const ownerPages = {
      '/xrpl/owner/': ['owner.html', 'text/html; charset=utf-8'],
      '/xrpl/owner/owner.css': ['owner.css', 'text/css'],
      '/xrpl/owner/owner.mjs': ['owner.mjs', 'text/javascript']
    };
    if (ownerHost && (ownerCallback || Object.hasOwn(ownerPages,path))) {
      const [name,type] = ownerPages[ownerCallback ? '/xrpl/owner/' : path];
      const file = await retrieve(env,name);
      if (!file.ok) throw Error('Owner page unavailable');
      result = response(file.body,type);
    } else if (ownerHost && path === '/xrpl/owner/status') {
      result = json(await ownerStatus(env));
    } else if (ownerSign) {
      result = await createOwnerRequest(request,env);
    } else if (publicFiles.has(path)) {
      const [name,type]=publicFiles.get(path);const a=await retrieve(env,name);
      if (a.status!==200) throw Error('Site asset unavailable');
      result=response(a.body,type);
      if (name==='home.html') result.headers.set('Content-Security-Policy',security['Content-Security-Policy'].replace('https://xumm.app;',
        'https://xumm.app wss://relay.walletconnect.org wss://relay.walletconnect.com https://verify.walletconnect.com https://verify.walletconnect.org; frame-src https://verify.walletconnect.com https://verify.walletconnect.org;'));
    } else if (path.startsWith('/xrpl/metadata/') || path.startsWith('/xrpl/art/')) {
      result=await metadata(env,path,url.origin,now);
    } else if (path==='/xrpl/api/top50') {
      if (now<REVEAL_AT) result=json({revealed:false});
      else result=json({revealed:true,rows:await readRanking(env)});
    } else if (path==='/xrpl/api/storage-check' && env.STORAGE_CHECK &&
               request.headers.get('Authorization')==='Bearer '+env.STORAGE_CHECK) {
      const shard='m00.json', asset=await retrieve(env,shard);
      if (asset.status!==200) throw Error('Storage unavailable');
      const [row]=JSON.parse(new TextDecoder().decode(await openAsset(env,shard,await asset.arrayBuffer())));
      const png=await artwork(env,'0000',row);
      const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',png)),b=>b.toString(16).padStart(2,'0')).join('');
      await readRanking(env);
      const verified=fingerprint===row.sha256 && Number.isInteger(row.rarity?.rank) && typeof row.rarity.score==='string';
      result=json({verified},verified?200:503);
    } else if (path==='/xrpl/api/mint-price') {
      const buyer=url.searchParams.get('buyer') ?? '';
      if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(buyer)) return json({error:'Invalid buyer'},400);
      const net=network(env), ledger=await snapshot(net);
      const price=await primaryMintPrice(env,net.name,buyer,ledger,params=>rpc(net,'account_nfts',params));
      result=json({buyer,price,ledger:ledger.seq});
    } else if (path==='/xrpl/api/status') {
      const net=network(env); result=json({network:net.name,issuer:net.issuer,walletConnectProjectId:/^[a-f0-9]{32}$/i.test(env.WALLETCONNECT_PROJECT_ID || '') ? env.WALLETCONNECT_PROJECT_ID : null,xamanClientId:/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(env.XAMAN_CLIENT_ID || '') ? env.XAMAN_CLIENT_ID : null,open:env.SALES_OPEN==='yes' && !!pixelCollection(env,net.name),price:PUBLIC_PRICE,holderPrice:HOLDER_PRICE,serverTime:now,revealAt:new Date(REVEAL_AT).toISOString()});
    } else if (path==='/xrpl/api/batch-receipt') {
      const params=url.searchParams, buyer=params.get('buyer'), offers=(params.get('offers') || '').split(',');
      const sequence=Number(params.get('sequence')), last=Number(params.get('last')), hash=params.get('hash');
      if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(buyer || '') || offers.length<2 || offers.length>8 ||
          new Set(offers).size!==offers.length || offers.some(id=>!ID.test(id)) ||
          !Number.isSafeInteger(last) || last<16 || !Number.isSafeInteger(sequence) || sequence<1 ||
          sequence+offers.length>0xffffffff || (hash!==null && !ID.test(hash))) return json({error:'Invalid batch receipt'},400);
      result=await batchReceipt(network(env),buyer,offers,sequence,last,hash);
    } else if (path==='/xrpl/api/offer' || path==='/xrpl/api/receipt' || path==='/xrpl/api/reconcile') {
      const buyer=url.searchParams.get('buyer') || '', id=url.searchParams.get('offer');
      if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(buyer) || (id!==null && !ID.test(id))) return json({error:'Invalid request'},400);
      const net=network(env);
      if (path.endsWith('/reconcile')) {
        if (!id) return json({error:'Missing offer'},400);
        result=await reconcile(net,buyer,id,Number(url.searchParams.get('last')));
      } else if (path.endsWith('/receipt')) {
        const hash=url.searchParams.get('hash');
        if (!ID.test(hash) || !id) return json({error:'Invalid receipt'},400);
        result=await receipt(net,hash,id,buyer,Number(url.searchParams.get('last')));
      } else {
        if (env.SALES_OPEN!=='yes') return json({error:'Sales closed'},409);
        const count=Number(url.searchParams.get('count') ?? 1);
        if (!Number.isInteger(count) || count<1 || count>8 || (id && count!==1)) return json({error:'Invalid offer count'},400);
        const q=await quote(net,buyer,env.METADATA_ORIGIN || url.origin,id,env.REVEALED_METADATA_CID,count,env);
        result=q?json(q):json({error:'No eligible offer'},404);
      }
    } else return response('','text/plain',404);
    return request.method==='HEAD'?new Response(null,result):result;
  } catch (error) {console.error('CoolBears request failed',error.name,error.message);return json({error:'Temporarily unavailable'},503);}
}
export default {fetch:(request,env)=>handle(request,env)};
