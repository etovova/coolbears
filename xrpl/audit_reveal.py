"""Cross-check the private CoolBears release against the original CAR offline."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile

from archive import Original, require
from ipfs_release import cid_string
from prepare import COUNT, verify_png


def read_metadata(release):
    with ZipFile(release) as bundle:
        report = json.loads(bundle.read('revealed.json'))
        metadata = Original.from_bytes(bundle.read('revealed.car'))
    require(cid_string(metadata.root) == report['metadata'], 'Release root mismatch')
    entries = list(metadata.files())
    slots = dict(entries)
    expected = {f'/{i:04d}.json' for i in range(COUNT)}
    require(len(entries) == COUNT and slots.keys() == expected, 'Invalid release slots')
    return report, {path[1:5]: json.loads(metadata.file(cid)) for path, cid in entries}


def audit(source, release):
    report, slots = read_metadata(release)
    original = Original(source)
    require(cid_string(original.root) == report['originals'], 'Original root mismatch')
    entries = list(original.files())
    files = dict(entries)
    require(len(entries) == len(files), 'Duplicate original paths')
    numbers = {f'{n:04d}' for n in range(COUNT)}
    for directory, suffix in [('images', 'png'), ('metadata', 'json')]:
        expected = {f'/{directory}/{n}.{suffix}' for n in numbers}
        actual = {p for p in files if p.startswith(f'/{directory}/') and p.endswith('.'+suffix)}
        require(actual == expected, 'Incomplete original directory')

    seen_numbers, ranks, image_hashes = set(), set(), set()
    traits = Counter()
    for slot, meta in slots.items():
        number = meta['name'].removeprefix('CoolBears #')
        require(number in numbers and number not in seen_numbers, 'Invalid original number')
        seen_numbers.add(number)
        image_cid = files[f'/images/{number}.png']
        png = original.file(image_cid)
        verify_png(png)
        image_hashes.add(hashlib.sha256(png).digest())
        src = json.loads(original.file(files[f'/metadata/{number}.json']))
        require(src['image'].endswith('/'+number+'.png'), 'Original image mismatch')
        for key in ['name', 'description', 'attributes']:
            require(meta[key] == src[key], 'Original metadata mismatch')
        attributes = meta['attributes']
        require(len(attributes) == 7 and len({a['trait_type'] for a in attributes}) == 7
                and all('value' in a for a in attributes), 'Invalid traits')
        traits.update(a['trait_type'] for a in attributes)
        uri = 'ipfs://' + cid_string(image_cid)
        props = meta['properties']
        require(meta['image'] == uri and props['files'] == [{'uri': uri, 'type': 'image/png'}],
                'Release image mismatch')
        require(meta['external_url'] == f'https://coolbears-nfts.com/xrpl/?slot={slot}#rarity',
                'Release slot mismatch')
        rarity = src['properties']['rarity']
        rank = rarity['rank']
        require(type(rank) is int and props['rarity'] == rarity and props['collection_size'] == COUNT
                and props['top_percent'] == rank / 100, 'Release rarity mismatch')
        ranks.add(rank)
    require(ranks == set(range(1, COUNT+1)) and len(image_hashes) == COUNT,
            'Duplicate image or rarity rank')
    require(report['count'] == COUNT and report['traits'] == sum(traits.values()),
            'Release totals mismatch')
    return {'slots': len(slots), 'verified_unique_pngs': len(image_hashes),
            'original_descriptions': len(seen_numbers), 'distinct_ranks': len(ranks),
            'trait_entries': sum(traits.values()), 'archive_parts': len(original.parts),
            'both_car_roots_match': True}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('original_directory', type=Path)
    parser.add_argument('private_release_zip', type=Path)
    args = parser.parse_args()
    print(json.dumps(audit(args.original_directory, args.private_release_zip)))
