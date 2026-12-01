# Textures of the 3D view

Encoded to KTX2 by `client/scripts/encode-textures.mjs` from these sources (1K JPG). All CC0 1.0
(public domain, no attribution required; credited anyway).

| Folder             | Source                                                                               | Licence | Real size of one tile |
| ------------------ | ------------------------------------------------------------------------------------ | ------- | --------------------- |
| `oak-floor/`       | ambientCG [WoodFloor051](https://ambientcg.com/view?id=WoodFloor051)                 | CC0 1.0 | 1.8 m                 |
| `tile-floor/`      | ambientCG [Tiles105](https://ambientcg.com/view?id=Tiles105)                         | CC0 1.0 | 1.0 m                 |
| `paint-wall/`      | ambientCG [Plaster002](https://ambientcg.com/view?id=Plaster002) (normal, roughness) | CC0 1.0 | 1.5 m (set by us)     |
| `render-exterior/` | ambientCG [Plaster003](https://ambientcg.com/view?id=Plaster003)                     | CC0 1.0 | 2 m (set by us)       |

The styles' wood floors (P5.4) are encoded by `server/scripts/encodeSurfaces.ts`
(`npm run textures:encode` in `server/`, ktx2-encoder + sharp; normal map of the herringbone at
512 px). The styles' wall paint reuses `paint-wall/` in another colour.

| Folder               | Style        | Source                                                                                            | Licence | Real size of one tile |
| -------------------- | ------------ | ------------------------------------------------------------------------------------------------- | ------- | --------------------- |
| `smoked-oak-floor/`  | modern       | ambientCG [WoodFloor062](https://ambientcg.com/view?id=WoodFloor062), colour desaturated (× 0.35) | CC0 1.0 | 2 m (set by us)       |
| `ash-floor/`         | Scandinavian | ambientCG [WoodFloor047](https://ambientcg.com/view?id=WoodFloor047)                              | CC0 1.0 | 1.3 m                 |
| `herringbone-floor/` | classic      | ambientCG [WoodFloor014](https://ambientcg.com/view?id=WoodFloor014)                              | CC0 1.0 | 1.6 m (set by us)     |

`client/public/basis/` holds three.js's Basis Universal transcoder (`basis_transcoder.js` /
`.wasm`, Apache-2.0, from `three/examples/jsm/libs/basis/`), which decodes these files in the
browser.
`client/public/draco/` holds three.js's Draco decoder for glTF (`draco_decoder.wasm` /
`draco_wasm_wrapper.js`, Apache-2.0, from `three/examples/jsm/libs/draco/gltf/`), which decodes
compressed furniture models (P5). The furniture's own credits are on the app's `/credits` page.
