"""Exercise the published Testnet checkout with an unmodified official GemWallet."""
import hashlib
import io
import json
from pathlib import Path
import re
import secrets
import sys
import tempfile
import time
from urllib.parse import parse_qs, urlparse
from urllib.request import Request, urlopen
from zipfile import ZipFile

from playwright.sync_api import Error as BrowserError, expect, sync_playwright
from xrpl.wallet import Wallet

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from testnet_mint import RPC, get, rpc, snapshot
from verify_testnet_sale import verify

ISSUER = "r9uqmjDy85D9Grmyk42PdWoPmaCBY6eNpP"
PRICE = "35000000"

SITE = "https://testnet.coolbears-nfts.com"
PACKAGE = ("https://clients2.google.com/service/update2/crx?response=redirect"
           "&prodversion=158.0.0.0&acceptformat=crx3"
           "&x=id%3Degebedonbdapoieedfcfkofloclfghab%26installsource%3Dondemand%26uc")
# SHA-256 of the Chrome Store CRX whose publisher key was verified for this ID.
DIGEST = "a14b315e436e128b0c9653d779269b8983d1e69e3009b1787ea41cdeeb0cd0b3"


def read_json(url, data=None):
    body = None if data is None else json.dumps(data).encode()
    with urlopen(Request(url, data=body, headers={"Content-Type": "application/json"}), timeout=35) as response:
        return json.load(response)


def button(page, label):
    return page.get_by_role("button", name=label, exact=True)


def configure(page, buyer, password):
    button(page, "Import a wallet").click()
    page.get_by_text("Family Seed", exact=True).click()
    page.locator("#seed").fill(buyer.seed)
    button(page, "Next").click()
    page.locator("#password").fill(password)
    page.locator("#confirm-password").fill(password)
    button(page, "Next").click()
    button(page, "Finish").click()
    indicator = page.get_by_test_id("network-indicator")
    # A first import may return to Welcome before the wallet context is reloaded.
    page.goto("chrome-extension://" + urlparse(page.url).netloc + "/index.html")
    unlock = button(page, "Unlock")
    indicator.or_(unlock).first.wait_for(timeout=20000)
    if unlock.is_visible():
        page.locator('input[type="password"]').fill(password)
        page.get_by_label("Keep me logged in for 30 minutes").check()
        unlock.click()
    indicator.click()
    page.get_by_text("Testnet", exact=True).click()
    expect(indicator).to_have_text("Testnet", timeout=45000)


def checkout(context, base, buyer, password):
    site = context.new_page()
    observed = {}
    stages = []
    clicked = set()

    def observe(response):
        parsed = urlparse(response.url)
        if parsed.netloc != urlparse(SITE).netloc or response.status != 200:
            return
        endpoint = parsed.path.removeprefix("/xrpl/api/")
        if endpoint in ("challenge", "mint", "offer", "receipt"):
            observed[endpoint] = response.json()

    site.on("response", observe)
    site.on("console", lambda line: print(line.text, flush=True) if line.text.startswith("Wallet API ") else None)
    site.add_init_script("""
        window.addEventListener('message', ({source,data}) => {
          if (source !== window || !data) return;
          if (data.source === 'GEM_WALLET_MSG_REQUEST') {
            console.log('Wallet API request ' + data.type);
            if (data.type === 'REQUEST_ACCEPT_NFT_OFFER/V3')
              window.observedSellOffer = data.payload?.NFTokenSellOffer;
          }
          if (data.source === 'GEM_WALLET_MSG_RESPONSE')
            console.log('Wallet API response ' + Object.keys(data.result || {}).join(','));
        });
    """)
    context.on("page", lambda page: page.on("framenavigated", lambda frame:
               print("Wallet screen", urlparse(frame.url).path, flush=True) if frame.url.startswith(base) else None))
    site.goto(SITE, wait_until="domcontentloaded")
    expect(site.locator("#buy")).to_contain_text("10–35 test XRP")
    site.bring_to_front()
    site.locator("#walletBtn").click()
    site.locator("[data-wallet=gem]").click()

    def handle_popup(popup):
        if not popup.url.startswith(base + "/") or popup in clicked:
            return
        action = popup.get_by_role("button", name=re.compile("^(Share|Sign|Submit|Unlock)$", re.I))
        if not action.count() or not action.first.is_visible() or not action.first.is_enabled():
            return
        name = action.first.inner_text().strip().lower()
        if name == "unlock":
            popup.locator('input[type="password"]').fill(password)
            action.first.click()
            return
        route = urlparse(popup.url)
        query = route.query or urlparse(route.fragment).query
        origin = parse_qs(query).get("url", [""])[0]
        if name == "share":
            assert origin in (SITE, SITE + "/", urlparse(SITE).netloc), "Unexpected wallet request origin"
        if name == "sign":
            challenge = observed["challenge"]["message"]
            assert "Wallet " + buyer.address + "\n" in challenge
            assert "Site " + SITE + "\n" in challenge and "\nMaximum NFT price 35 test XRP\n" in challenge
            assert popup.get_by_text(challenge, exact=True).count(), "Wrong reservation displayed"
        elif name == "submit":
            order, offer = observed["mint"], observed["offer"]
            assert order["state"] == "open" and order["id"] == offer["id"] and order["token"] == offer["token"]
            assert offer["price"] == PRICE and re.fullmatch("[0-9A-F]{64}", offer["id"])
            assert site.evaluate("window.observedSellOffer") == offer["id"]
            current = snapshot()
            entry = get("ledger_entry", index=offer["id"], ledger_hash=current["hash"])["node"]
            assert (entry["LedgerEntryType"], entry["Owner"], entry["Amount"], entry["Destination"],
                    entry["NFTokenID"], entry["Flags"]) == ("NFTokenOffer", ISSUER, PRICE, buyer.address, offer["token"], 1)
            assert "Accept NFT Offer" in popup.locator("body").inner_text()
            assert "submit" not in stages, "Only one purchase is allowed"
        else:
            assert name == "share"
        clicked.add(popup)
        stages.append(name)
        print("GemWallet:", name, flush=True)
        action.first.click()

    deadline = time.monotonic() + 155
    requested = False
    connect_deadline = time.monotonic() + 25
    while time.monotonic() < deadline:
        for popup in context.pages:
            if popup != site and not popup.is_closed():
                try:
                    handle_popup(popup)
                except BrowserError:
                    # Permission prompts close themselves after sharing or approving.
                    if not popup.is_closed():
                        raise
        if not requested and buyer.address[:6] in site.locator("#walletBtn").inner_text():
            expect(site.locator("#total")).to_have_text("35")
            site.locator("#buy").click()
            requested = True
        if "receipt" in observed and observed["receipt"].get("state") == "complete":
            receipt = observed["receipt"]
            site.locator("#receipt").wait_for(state="visible", timeout=6000)
            assert site.locator("#receipt").get_attribute("href") == "https://testnet.xrpl.org/transactions/" + receipt["hash"]
            assert "sign" in stages and "submit" in stages
            reservation = observed["mint"]
            assert reservation["id"] == observed["offer"]["id"]
            assert reservation["token"] == receipt["token"]
            settlement = verify(reservation["mint"], receipt["hash"], issuer=ISSUER)
            assert settlement["token"] == reservation["token"] and settlement["buyer"] == buyer.address
            accepted = get("tx", transaction=receipt["hash"])
            assert accepted["validated"] and accepted["tx_json"]["NFTokenSellOffer"] == reservation["id"]
            return {**settlement, "offer": reservation["id"]}
        if not requested and time.monotonic() >= connect_deadline:
            break
        if requested and site.locator("#buy").is_enabled() and site.locator("#buy").text_content() == "Check transaction":
            site.locator("#buy").click()
        site.wait_for_timeout(180)
    details = [(urlparse(p.url).path, p.get_by_role("button").all_text_contents()) for p in context.pages if not p.is_closed()]
    raise RuntimeError(f"Checkout incomplete. Stages {stages}, endpoints {list(observed)}, pages {details}, site {site.locator('#walletInfo').inner_text()} {site.locator('#message').inner_text()}")


def main():
    buyer = Wallet.create()
    password = secrets.token_urlsafe(32)
    with tempfile.TemporaryDirectory() as root, sync_playwright() as p:
        extension = Path(root) / "gemwallet"
        with urlopen(PACKAGE, timeout=45) as response:
            crx = response.read()
        assert hashlib.sha256(crx).hexdigest() == DIGEST, "Review the new GemWallet package before running"
        with ZipFile(io.BytesIO(crx)) as archive:
            archive.extractall(extension)
        version = json.loads((extension / "manifest.json").read_text())["version"]
        context = p.chromium.launch_persistent_context(
            str(Path(root) / "profile"), channel="chromium", headless=False, locale="en-US",
            args=[f"--disable-extensions-except={extension}", f"--load-extension={extension}"])
        try:
            worker = next(iter(context.service_workers), None) or context.wait_for_event("serviceworker")
            base = "chrome-extension://" + urlparse(worker.url).netloc
            wallet = context.new_page()
            wallet.goto(base + "/index.html")
            try:
                configure(wallet, buyer, password)
            except Exception:
                print("Wallet setup screen:", urlparse(wallet.url).path,
                      wallet.locator("h1,h2,button").all_text_contents(), flush=True)
                raise
            print("Installed GemWallet", version, "on Testnet", flush=True)
            preflight = context.new_page()
            result = preflight.goto(SITE, wait_until="domcontentloaded")
            print("Storefront", result.status, preflight.title(), flush=True)
            assert result.ok, f"Storefront returned {result.status} to Chromium"
            status = preflight.evaluate("async () => (await fetch('/xrpl/api/status')).json()")
            assert (status["network"], status["issuer"], status["open"], status["price"]) == ("Testnet", ISSUER, True, PRICE)
            preflight.close()
            snapshot()
            read_json("https://faucet.altnet.rippletest.net/accounts", {"destination":buyer.address,"usageContext":"CoolBears Testnet browser checkout"})
            for attempt in range(20):
                funded = rpc(RPC, "account_info", account=buyer.address, ledger_index="validated")
                if funded.get("validated") and int(funded.get("account_data", {}).get("Balance", "0")) > int(PRICE) + 2000000:
                    break
                assert funded.get("error") in (None, "actNotFound"), funded.get("error")
                time.sleep(2)
            else:
                raise RuntimeError("Faucet credit did not reach a validated Testnet ledger")
            print("Test buyer", buyer.address, flush=True)
            result = checkout(context, base, buyer, password)
            print(json.dumps({"gemwallet": version, **result}, indent=2), flush=True)
        finally:
            context.close()


if __name__ == "__main__":
    main()
