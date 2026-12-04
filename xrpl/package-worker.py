"""Build the Worker entry module, embedding the small public pages and wallet SDK."""
import base64
import json
import sys
from pathlib import Path
base=Path(__file__).resolve().parent
public={name:(base/path).read_text() for name,path in {
    "owner.css":"web/owner.css","owner.html":"web/owner.html","owner.mjs":"web/owner.mjs","authorize.json":"launch/mainnet-signer/authorize.json",
    "walletconnect.mjs":"web/walletconnect.mjs","reservation-envelope.mjs":"web/reservation-envelope.mjs","walletconnect-sdk.mjs":"hosted-testnet/build/walletconnect-sdk.mjs",
    "navigation.mjs":"web/navigation.mjs","home.html":"web/index.html","testnet.html":"web/testnet.html","firstledger.mjs":"web/firstledger.mjs","xaman.mjs":"web/xaman.mjs","app.js":"web/app.js","rarity.mjs":"web/rarity.mjs","site.css":"web/site.css",
    "wallet.js":"vendor/gemwallet.js","crossmark.js":"vendor/crossmark.js","translations.mjs":"web/translations.mjs","privacy.html":"web/privacy.html","terms.html":"web/terms.html"}.items()}
print("import {handle} from './worker.mjs';")
print("const pages="+json.dumps(public,ensure_ascii=False)+";")
cover=(base.parent/'assets/brand/gallery-cover-512.webp').read_bytes()
print("const galleryCover=Uint8Array.from(atob("+json.dumps(base64.b64encode(cover).decode("ascii"))+"), c=>c.charCodeAt(0));")
# Only the versioned public storefront media ship in this table.
presentation_images = {
    name: base64.b64encode((base.parent / 'assets/brand' / name).read_bytes()).decode('ascii')
    for name in ['hero-768-5f23ff0e57.webp', 'hero-1254-08b887f848.webp', 'collection-loop-5715915ca5.avif']
}
print("const presentationImages=" + json.dumps(presentation_images) + ";")
print("""const brand='https://raw.githubusercontent.com/etovova/coolbears/4e6bb2764b02772da79dfe2752ca09d33889a114/assets/';
const originals={'cover.gif':'collection/gif.gif','logo.png':'collection/logo.png','hero.png':'brand/hero-20261003.png','gallery.png':'brand/gallery-20261003.png','brand-logo.png':'brand/logo-20261003.png'};
export default {fetch(request,env){
  const binding=env.ASSETS;
  const assets={async fetch(req){
    const name=new URL(req.url).pathname.slice('/internal/'.length);
    if(name==="gallery-cover.webp")return new Response(galleryCover);
    if(Object.hasOwn(presentationImages,name)) return new Response(Uint8Array.from(atob(presentationImages[name]), c=>c.charCodeAt(0)));
    if(Object.hasOwn(pages,name))return new Response(pages[name]);
    if(binding && (!Object.hasOwn(originals,name) || name==='logo.png'||name==='cover.gif'))return binding.fetch(req);
    if(Object.hasOwn(originals,name))return fetch(brand+originals[name],{cf:{cacheTtl:86400,cacheEverything:true}});
    return new Response(null,{status:404});
  }};
  return handle(request,{...env,ASSETS:assets});
}};""")
