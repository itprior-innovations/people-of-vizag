import { makeOsmDistrict } from './make'
import rushikonda from '../rushikonda/osm.json'
import jagadamba from '../jagadamba/osm.json'
import mvpcolony from '../mvpcolony/osm.json'
import siripuram from '../siripuram/osm.json'
import dwarakanagar from '../dwarakanagar/osm.json'
import gajuwaka from '../gajuwaka/osm.json'
import simhachalam from '../simhachalam/osm.json'
import araku from '../araku/osm.json'

// Every OSM-built district, one factory call each. Data (c) OpenStreetMap contributors, ODbL, fetched 2026-12-07.
// Building heights are INFERRED by type unless OSM tags levels/height. No shop or landmark names asserted.
export const OSM_DISTRICTS = {
  rushikonda: makeOsmDistrict('rushikonda', rushikonda, 'RUSHIKONDA'),
  jagadamba: makeOsmDistrict('jagadamba', jagadamba, 'JAGADAMBA JUNCTION'),
  mvpcolony: makeOsmDistrict('mvpcolony', mvpcolony, 'MVP COLONY'),
  siripuram: makeOsmDistrict('siripuram', siripuram, 'SIRIPURAM'),
  dwarakanagar: makeOsmDistrict('dwarakanagar', dwarakanagar, 'DWARAKA NAGAR'),
  gajuwaka: makeOsmDistrict('gajuwaka', gajuwaka, 'GAJUWAKA'),
  simhachalam: makeOsmDistrict('simhachalam', simhachalam, 'SIMHACHALAM'),
  araku: makeOsmDistrict('araku', araku, 'ARAKU VALLEY'),
}
