## [0.5.0-dev.1](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.4.0...v0.5.0-dev.1) (2026-12-29)

### Features

* **opname:** add Last Scan card with Lot/ED entry ([6a1385a](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/6a1385a921b7daa76f6966b9c1266a193fc542ac))
* **opname:** ask to keep or replace a Lot's ED on conflict ([f88574a](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/f88574a4ccfa62c9d721221e74100a56a23e5fe2))
* **opname:** count a scanner burst in Lot/ED as a new scan ([87a27fd](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/87a27fd5f05973eeb29a59694cc9f85b721455be))
* **opname:** enforce Last Scan attach rules by Tracking Type ([567edb1](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/567edb1f8ea5214e0d53ef88b69b17fe4ddc75ee))
* **opname:** enter Lot/ED per captured code in the camera dialog ([f6e25cb](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/f6e25cbcf19e8ea98653cfd3e0a596a57cde3ce7))
* **opname:** fill Last Scan Lot/ED from GS1 codes ([8b241e0](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/8b241e0fcd7656c7ebe655c5af71bcf55a651282))
* **validation:** add shared input validation ([3c3a9d6](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/3c3a9d656f03e5b0fc1be111f84ad52094f208e5))

### Bug Fixes

* **validation:** preserve legacy payloads ([590ab20](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/590ab2034acdb1d010be431b2d81ddfff3b78c68))

## [0.4.0](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.3.0...v0.4.0) (2026-12-29)

### Features

* add protected opname forms and replacement validation ([b3201f9](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/b3201f9c9331a93ed7c7a3109a5e0eaa4c76cfa7))
* authorize final form replacements from opname UI ([77d7570](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/77d7570b9c4e7d7d6559af5c73e77feb31d13e6a))
* **barcode:** add Test Print to check presets against Media ([ee25bae](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/ee25bae909f18dda6218388623b0688b10f4d591))
* **docs:** add app screenshots to the Stock opname pages ([42e3370](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/42e337044c70fe0dc12563ec973978ea13893107))
* **docs:** capture Accurate screenshots for stock opname and access pages ([1388d44](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/1388d4400bb1d20ab3660720581a9b5ce216e5c3))
* **docs:** capture Accurate screenshots from the docs Data Usaha ([3ac9790](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/3ac97901110b2b337f20bb50e5ac27538205ba0b))
* **docs:** capture app screenshots for the docs ([722ce28](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/722ce2831eed43924bf8067ed8502a6facdfaa66))
* **docs:** capture barcode printing and access screenshots ([7533784](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/753378469fec298adc6b487c6d8d8dcdc8a0bd09))
* **docs:** commit the docs screenshots, refreshing only changed pictures ([5c985bc](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/5c985bc628e0e5bd3d5116c6e7b999938e3cc91c))
* **docs:** seed the docs Data Usaha from the mock dataset ([de8afbf](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/de8afbfe5ce763d3b73b65ca3df7612c031fd836))
* **docs:** seed the screenshot app with a fictional mock dataset ([804c87a](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/804c87aafa222ec2c1e7aa949b51f81604463358))
* expose protected Stock Opname Form export ([468b761](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/468b761e090457fc976d1866de5270ec5578b46d))
* **opname:** add hold-to-scan camera batches ([5b772cf](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/5b772cf9d5aad3cdcb62ade7bcbe73f88e6ab71f))
* **opname:** build the Stok Opname Form on the server and close opname-results gaps ([ca4ea81](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/ca4ea819861e13021e6828fa643fb7169fc2dd71))
* **opname:** limit barcode detection to the square viewfinder ([96b52c6](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/96b52c6f1a6703b4d157ac36c2a9c34b5e9c8dc6))
* **opname:** make accepted Session Replacement results authoritative and reviewable ([46deb20](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/46deb207e49a811f84285cec0b0678bc916d8d30))
* preview warehouse imports in a dialog and split combined units ([755b639](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/755b6397e2c770ad8394ea2c55ef0a17344b05fc))
* **printing:** remove the stock opname audit sheet print mode ([4b8b8cf](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/4b8b8cf9fd706f9ac805793c5e5fedadb2fa60f8))
* reconcile pending receipts and show item-level export blockers ([eac5b8c](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/eac5b8c72c250b2d9ac3bb95d36a7c49a3e7a013))

### Bug Fixes

* **docs:** build docs without screenshots when the capture crashes ([67cfc2a](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/67cfc2a0696958520536f07cfe8119844cc982f5))
* **docs:** guard Accurate captures with an allow-list of read endpoints ([2862c2d](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/2862c2dd084aa0b54eaeb5836ea1649539659b7e))
* **docs:** require DOCS_ACCURATE=1 and refuse memorize steps in Accurate capture ([4da797e](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/4da797e3a3d9b25769c9c7a7f1e463d0b0dce63e))
* **lint:** clear oxlint warnings and lint-flagged reactive scopes ([e4fe63a](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/e4fe63aebb91920611de125cc35ccc0a40ad7fe5))
* **opname:** exclude duplicate Lot dates from replacement changes ([14cae22](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/14cae22525e7677fc831442e63db11db9d6cebd0))
* update worker names ([7acc8f6](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/7acc8f636c70012bea2d36c2735edb034b8fb6da))
* use variables for deployment settings ([e07ae20](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/e07ae2097b967798c164a9620638c477964ce493))

## [0.4.0-dev.8](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.4.0-dev.7...v0.4.0-dev.8) (2026-12-29)

### Bug Fixes

* **opname:** exclude duplicate Lot dates from replacement changes ([14cae22](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/14cae22525e7677fc831442e63db11db9d6cebd0))

## [0.4.0-dev.7](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.4.0-dev.6...v0.4.0-dev.7) (2026-12-28)

### Features

* **opname:** build the Stok Opname Form on the server and close opname-results gaps ([ca4ea81](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/ca4ea819861e13021e6828fa643fb7169fc2dd71))
* **opname:** make accepted Session Replacement results authoritative and reviewable ([46deb20](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/46deb207e49a811f84285cec0b0678bc916d8d30))

### Bug Fixes

* **lint:** clear oxlint warnings and lint-flagged reactive scopes ([e4fe63a](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/e4fe63aebb91920611de125cc35ccc0a40ad7fe5))

## [0.4.0-dev.6](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.4.0-dev.5...v0.4.0-dev.6) (2026-12-28)

### Features

* add protected opname forms and replacement validation ([b3201f9](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/b3201f9c9331a93ed7c7a3109a5e0eaa4c76cfa7))
* authorize final form replacements from opname UI ([77d7570](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/77d7570b9c4e7d7d6559af5c73e77feb31d13e6a))
* expose protected Stock Opname Form export ([468b761](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/468b761e090457fc976d1866de5270ec5578b46d))
* preview warehouse imports in a dialog and split combined units ([755b639](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/755b6397e2c770ad8394ea2c55ef0a17344b05fc))
* reconcile pending receipts and show item-level export blockers ([eac5b8c](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/eac5b8c72c250b2d9ac3bb95d36a7c49a3e7a013))

## [0.4.0-dev.5](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.4.0-dev.4...v0.4.0-dev.5) (2026-12-28)

### Features

* **opname:** limit barcode detection to the square viewfinder ([96b52c6](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/96b52c6f1a6703b4d157ac36c2a9c34b5e9c8dc6))

## [0.4.0-dev.4](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.4.0-dev.3...v0.4.0-dev.4) (2026-12-28)

### Features

* **opname:** add hold-to-scan camera batches ([5b772cf](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/5b772cf9d5aad3cdcb62ade7bcbe73f88e6ab71f))

## [0.4.0-dev.3](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.4.0-dev.2...v0.4.0-dev.3) (2026-12-28)

### Features

* **barcode:** add Test Print to check presets against Media ([ee25bae](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/ee25bae909f18dda6218388623b0688b10f4d591))
* **printing:** remove the stock opname audit sheet print mode ([4b8b8cf](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/4b8b8cf9fd706f9ac805793c5e5fedadb2fa60f8))

## [0.4.0-dev.2](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.4.0-dev.1...v0.4.0-dev.2) (2026-12-25)

### Features

* **docs:** commit the docs screenshots, refreshing only changed pictures ([5c985bc](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/5c985bc628e0e5bd3d5116c6e7b999938e3cc91c))

## [0.4.0-dev.1](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.3.1-dev.2...v0.4.0-dev.1) (2026-12-25)

### Features

* **docs:** add app screenshots to the Stock opname pages ([42e3370](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/42e337044c70fe0dc12563ec973978ea13893107))
* **docs:** capture Accurate screenshots for stock opname and access pages ([1388d44](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/1388d4400bb1d20ab3660720581a9b5ce216e5c3))
* **docs:** capture Accurate screenshots from the docs Data Usaha ([3ac9790](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/3ac97901110b2b337f20bb50e5ac27538205ba0b))
* **docs:** capture app screenshots for the docs ([722ce28](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/722ce2831eed43924bf8067ed8502a6facdfaa66))
* **docs:** capture barcode printing and access screenshots ([7533784](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/753378469fec298adc6b487c6d8d8dcdc8a0bd09))
* **docs:** seed the docs Data Usaha from the mock dataset ([de8afbf](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/de8afbfe5ce763d3b73b65ca3df7612c031fd836))
* **docs:** seed the screenshot app with a fictional mock dataset ([804c87a](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/804c87aafa222ec2c1e7aa949b51f81604463358))

### Bug Fixes

* **docs:** build docs without screenshots when the capture crashes ([67cfc2a](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/67cfc2a0696958520536f07cfe8119844cc982f5))
* **docs:** guard Accurate captures with an allow-list of read endpoints ([2862c2d](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/2862c2dd084aa0b54eaeb5836ea1649539659b7e))
* **docs:** require DOCS_ACCURATE=1 and refuse memorize steps in Accurate capture ([4da797e](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/4da797e3a3d9b25769c9c7a7f1e463d0b0dce63e))

## [0.3.1-dev.2](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.3.1-dev.1...v0.3.1-dev.2) (2026-12-25)

### Bug Fixes

* update worker names ([7acc8f6](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/7acc8f636c70012bea2d36c2735edb034b8fb6da))

## [0.3.1-dev.1](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.3.0...v0.3.1-dev.1) (2026-12-25)

### Bug Fixes

* use variables for deployment settings ([e07ae20](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/e07ae2097b967798c164a9620638c477964ce493))

## [0.3.0](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.2.0...v0.3.0) (2026-12-25)

### Features

* **opname:** add reconciliation report and acceptance fixes ([2571b4f](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/2571b4fe75d4e4aa542eda2ecafe0a68ba09d0dc))
* **opname:** add session review workspace ([abe02fb](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/abe02fb228660126985787da0c34132d246ce95c))
* **opname:** begin native workbook review ([e567ffb](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/e567ffb688c3158cad58c933b5b3b79922ef75ef))
* **opname:** capture tracking and pending dispatches ([ad3f3e4](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/ad3f3e4460c920c760770e9d4a8ac8831cda0ee3))
* **opname:** confirm tracking allocations and export readiness ([57a3a2c](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/57a3a2c86520e7b560fa80d3b75791079ff7eb4a))
* **opname:** define reconciliation and isolate sessions ([1fe3c0b](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/1fe3c0b6f6323c7c0f6babdd517d2c5d4a240216))

### Bug Fixes

* **opname:** use total stock and skip unmapped lookup rows ([f067094](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/f0670949cd8ebe6952961378d232dd7aef061bbd))

## [0.3.0-dev.1](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.2.0...v0.3.0-dev.1) (2026-12-24)

### Features

* **opname:** add reconciliation report and acceptance fixes ([2571b4f](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/2571b4fe75d4e4aa542eda2ecafe0a68ba09d0dc))
* **opname:** add session review workspace ([abe02fb](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/abe02fb228660126985787da0c34132d246ce95c))
* **opname:** begin native workbook review ([e567ffb](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/e567ffb688c3158cad58c933b5b3b79922ef75ef))
* **opname:** capture tracking and pending dispatches ([ad3f3e4](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/ad3f3e4460c920c760770e9d4a8ac8831cda0ee3))
* **opname:** confirm tracking allocations and export readiness ([57a3a2c](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/57a3a2c86520e7b560fa80d3b75791079ff7eb4a))
* **opname:** define reconciliation and isolate sessions ([1fe3c0b](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/1fe3c0b6f6323c7c0f6babdd517d2c5d4a240216))

### Bug Fixes

* **opname:** use total stock and skip unmapped lookup rows ([f067094](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/f0670949cd8ebe6952961378d232dd7aef061bbd))

## [0.2.0](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.1.0...v0.2.0) (2026-12-24)

### Features

* **auth:** enforce barcode page access ([bffc3d4](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/bffc3d4880c735024a29a5a00e71443b066f1509))
* **opname:** scope stock session access and deletion ([1ffcf69](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/1ffcf695e935603a5fae5d853146f4778145784f))
* **printing:** persist media tracking and improve helper flow ([e8a1853](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/e8a1853c2d8ef4190e29cbc093f1e6a4f13f9dcc))
* **printing:** replace QZ Tray with local print helper ([7a3cd16](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/7a3cd162c4ddd26a86835c51b426195e9d42fbdc))

### Bug Fixes

* **opname:** keep count controls visible while scrolling ([394e019](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/394e019831feb8d0ab3c927c36440824205885c4))

### Documentation

* **manual:** rewrite guides in plain language and fix inaccuracies ([3bfcc78](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/3bfcc78f61d45b55fe454c3329ac8054adb4f280))

## [0.2.0-dev.3](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.2.0-dev.2...v0.2.0-dev.3) (2026-12-21)

### Features

* **printing:** persist media tracking and improve helper flow ([e8a1853](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/e8a1853c2d8ef4190e29cbc093f1e6a4f13f9dcc))

## [0.2.0-dev.2](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.2.0-dev.1...v0.2.0-dev.2) (2026-12-20)

### Features

* **printing:** replace QZ Tray with local print helper ([7a3cd16](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/7a3cd162c4ddd26a86835c51b426195e9d42fbdc))

## [0.2.0-dev.1](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.1.1-dev.1...v0.2.0-dev.1) (2026-12-20)

### Features

* **auth:** enforce barcode page access ([bffc3d4](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/bffc3d4880c735024a29a5a00e71443b066f1509))
* **opname:** scope stock session access and deletion ([1ffcf69](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/1ffcf695e935603a5fae5d853146f4778145784f))

### Bug Fixes

* **opname:** keep count controls visible while scrolling ([394e019](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/394e019831feb8d0ab3c927c36440824205885c4))

## [0.1.1-dev.1](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.1.0...v0.1.1-dev.1) (2026-12-15)

### Documentation

* **manual:** rewrite guides in plain language and fix inaccuracies ([3bfcc78](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/3bfcc78f61d45b55fe454c3329ac8054adb4f280))

## [0.1.0](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.0.0...v0.1.0) (2026-12-15)

### Features

* add bilingual warehouse operator manual ([aba6b1d](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/aba6b1d377937b91aef1c09afcd29b0f013bc8e8))
* add durable reviewed barcode queues ([01124c2](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/01124c2c5c0975129dd5a296c6d9fbc082c2e4a5))
* **auth:** update google auth, request handling, and server env ([065308a](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/065308a15b63c95b2c89a6115faf8cadd3a01e43))
* **barcode:** redesign label designer and preset library ([19cc51c](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/19cc51caec1e32777ff0c3a250058af521de5438))
* **barcode:** redesign print workspace ([5aeb63e](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/5aeb63ead47ec8eb3739305936ce78dc45fad73b))
* bundle bilingual Starlight guides at /docs with each app release ([ceceef9](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/ceceef95cb66c2c141a87e822255a2557b5e470b))
* **docker:** add self-hosted image and compose setup ([4d0910a](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/4d0910a606449b79dd8cbcf8707af6a0374747b4))
* **opname:** add print items action to counting step ([2db73a1](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/2db73a18b6ee34050cffd9ce0602e5386a073bef))
* **opname:** align UI with stock-opname-orders, add scan qty input, and include pending issues in variance ([6dfee84](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/6dfee845001ed3f72bdab20b21f71cfe0ec5b6b1))
* **opname:** redesign stock opname workflow with 3-step stepper and toast feedback ([8f70910](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/8f7091002eac44cb668ddddffcde7f2400041f3e))
* rewrite warehouse-barcode on Cloudflare Workers with Solid 2.0 ([3c15311](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/3c153119b2775c40b8156e92f1c8ec87a16665f2))
* **version:** show build version, commit, date and mode ([f1b082c](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/f1b082c97481b2d6efc54afe53faff144b827340))

### Bug Fixes

* align barcode queue and stock opname workflows ([11f315b](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/11f315b0333d8d3d85b2010885e7bce0e6fdc283))
* **login:** move version text below privacy policy links ([00e8221](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/00e82215eb6e7abfe73ee3598026e18df6c896e7))
* **scanner:** support Firefox Android camera scanning ([67a0628](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/67a06289e71a13d5a1c31bd75bafe0d0e42d642e))

## [0.1.0-dev.1](https://github.com/awang-karisma/cim-warehouse-barcode-cf/compare/v0.0.0...v0.1.0-dev.1) (2026-12-15)

### Features

* add bilingual warehouse operator manual ([aba6b1d](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/aba6b1d377937b91aef1c09afcd29b0f013bc8e8))
* add durable reviewed barcode queues ([01124c2](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/01124c2c5c0975129dd5a296c6d9fbc082c2e4a5))
* **auth:** update google auth, request handling, and server env ([065308a](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/065308a15b63c95b2c89a6115faf8cadd3a01e43))
* **barcode:** redesign label designer and preset library ([19cc51c](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/19cc51caec1e32777ff0c3a250058af521de5438))
* **barcode:** redesign print workspace ([5aeb63e](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/5aeb63ead47ec8eb3739305936ce78dc45fad73b))
* bundle bilingual Starlight guides at /docs with each app release ([ceceef9](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/ceceef95cb66c2c141a87e822255a2557b5e470b))
* **docker:** add self-hosted image and compose setup ([4d0910a](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/4d0910a606449b79dd8cbcf8707af6a0374747b4))
* **opname:** add print items action to counting step ([2db73a1](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/2db73a18b6ee34050cffd9ce0602e5386a073bef))
* **opname:** align UI with stock-opname-orders, add scan qty input, and include pending issues in variance ([6dfee84](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/6dfee845001ed3f72bdab20b21f71cfe0ec5b6b1))
* **opname:** redesign stock opname workflow with 3-step stepper and toast feedback ([8f70910](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/8f7091002eac44cb668ddddffcde7f2400041f3e))
* rewrite warehouse-barcode on Cloudflare Workers with Solid 2.0 ([3c15311](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/3c153119b2775c40b8156e92f1c8ec87a16665f2))
* **version:** show build version, commit, date and mode ([f1b082c](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/f1b082c97481b2d6efc54afe53faff144b827340))

### Bug Fixes

* align barcode queue and stock opname workflows ([11f315b](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/11f315b0333d8d3d85b2010885e7bce0e6fdc283))
* **login:** move version text below privacy policy links ([00e8221](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/00e82215eb6e7abfe73ee3598026e18df6c896e7))
* **scanner:** support Firefox Android camera scanning ([67a0628](https://github.com/awang-karisma/cim-warehouse-barcode-cf/commit/67a06289e71a13d5a1c31bd75bafe0d0e42d642e))
