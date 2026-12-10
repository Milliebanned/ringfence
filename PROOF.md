# Proof: a full run on Aevum testnet

Every step of the guided demo, run on **QDay Aevum testnet (chain 44005)** against the deployed contract and the real tUSD8.
Demo amounts are scaled 1 : 1,000,000 ($46,000 = 0.046 tUSD8).

| | |
|---|---|
| Contract | [`0xE64E8E42ed9c86E3c82aC0fA5A517F54957DE211`](https://explorer-test.qday.info/address/0xE64E8E42ed9c86E3c82aC0fA5A517F54957DE211) |
| Deploy tx | [`0xecf47967…64fb`](https://explorer-test.qday.info/tx/0xecf4796703382795d6f44bd1a3611377318fabeb111e96d4d361c3851df464fb) (block 5,338,113) |
| Token | tUSD8 [`0x456569838f1d43009A91ebA4263147Afd7233483`](https://explorer-test.qday.info/address/0x456569838f1d43009A91ebA4263147Afd7233483) |
| Source deployed | `contracts/src/Ringfence.sol` at commit [`f8706de`](https://github.com/Milliebanned/ringfence/commit/f8706de) |
| Demo project | #2 |

## Transactions

| # | Step | Transaction(s) |
|---|---|---|
| 1 | Treasury tops up gas for 7 demo parties | [`0x740f8eaf…78c0`](https://explorer-test.qday.info/tx/0x740f8eaf358a3edf8dc4919ecc3d571445f6757849ce68b3773079d81c2a78c0) |
| 2 | Treasury funds the client with 0.12 tUSD8 (≈ $120,000 at demo scale) | [`0x3bc64e8c…5623`](https://explorer-test.qday.info/tx/0x3bc64e8c2fd5e52f762762589b782f81a6255db3100393d446970e6c4d4b5623) |
| 3 | Client creates the project | [`0xe365f9cf…10c1`](https://explorer-test.qday.info/tx/0xe365f9cf6856501c230afe08b095ca5a894362ef1deec7c737f275761b8710c1) |
| 4 | Client approves Ringfence to collect certified amounts | [`0x44c1be39…984e`](https://explorer-test.qday.info/tx/0x44c1be39ea0918f1ce68e500803c5117b60c8c17ada63686f26d4f2ed10a984e) |
| 5 | Halden adds Sparks Electrical (tier 1, $100,000, 5% retention) | [`0x2ac31d86…3646`](https://explorer-test.qday.info/tx/0x2ac31d86d0011eb7cd17bb367a6e3c879f8a1fb6db2975d90cfe7abd6c303646) |
| 6 | Halden adds Coldline HVAC (tier 1, $60,000, 5% retention) | [`0xb06456da…c66f`](https://explorer-test.qday.info/tx/0xb06456da02ddb9bdc7af2e42f4c213079124bd6a36be864fe549c911b93dc66f) |
| 7 | Sparks adds Wireworks (tier 2, $40,000, 3% retention) | [`0xe1a48207…5673`](https://explorer-test.qday.info/tx/0xe1a482070ebc404a3aef0c34addf45c9e74543fe5372919aa325da3ec6385673) |
| 8 | Halden submits certificate #1 ($46,000) | [`0x72614c88…f93e`](https://explorer-test.qday.info/tx/0x72614c88a4cd843a942e08ac682323826b17f6bfc73cf0b1fdbb59a319e1f93e) |
| 9 | Certifier approves certificate #1 | [`0x765c8045…6ad0`](https://explorer-test.qday.info/tx/0x765c8045b087b2c2c108ddd7189ef021aae925c2f4630fa4d04359d9bef76ad0) |
| 10 | **Client pays certificate #1: Halden, Sparks, Wireworks and Coldline all paid in this one transaction** | [`0xd7dfdce8…7854`](https://explorer-test.qday.info/tx/0xd7dfdce870193ca2ab56aac08261fb3a3c56fb65ee4c0e90a907d6757f9a7854) |
| 11 | **Halden goes bust** (wallet emptied to creditors) / client appoints Northgate | [`0x2905bd47…6d53`](https://explorer-test.qday.info/tx/0x2905bd471ba361b4b1a002ef6a08ec5b0cda9c4744aadd0de22f5548f05c6d53) · [`0xb167b482…3594`](https://explorer-test.qday.info/tx/0xb167b4821269e38c346c86aaeb188c556161e8cd8ad34cbff98a4214cc2b3594) |
| 12 | Northgate submits certificate #2 ($52,000) | [`0x7a4a34be…9c5f`](https://explorer-test.qday.info/tx/0x7a4a34be47fbb0c39a080a2a725b8097ebbb6dece0c1d96bf4ba5b80923c9c5f) |
| 13 | Certifier approves certificate #2 | [`0xe7f47118…7b59`](https://explorer-test.qday.info/tx/0xe7f4711854de4fb4767b2fb576805eb2fa16f34b472e77d001c6889a62d77b59) |
| 14 | Client pays certificate #2: four parties paid again in one transaction | [`0x66fb1928…ab44`](https://explorer-test.qday.info/tx/0x66fb19283f31fd81fa67a4b9d5e10996a44532a49bf951a54a579a1d75daab44) |
| 15 | Certifier certifies practical completion (defects period starts, 2 min in the demo) | [`0xdb272639…c027`](https://explorer-test.qday.info/tx/0xdb272639c1bad669a2d669b1c2d52a712b1dd7d654d725188a78cb705bc9c027) |
| 16 | Client raises a $1,200 defect claim against Sparks' retention | [`0x369bda85…66b3`](https://explorer-test.qday.info/tx/0x369bda85e9378f3168ad12c673561ef3f9599fd7e49b40b29eab405fcaa066b3) |
| 17 | Sparks disputes the claim | [`0xab520bf7…f09f`](https://explorer-test.qday.info/tx/0xab520bf77e2106c2ddf607d6568244c554b09763528954db9237ea505a3ff09f) |
| 18 | Certifier awards the client $400; $800 stays with Sparks | [`0x35f89056…b909`](https://explorer-test.qday.info/tx/0x35f8905606899e51b14989adaeae00e0db171427e2e926677cc5f6968c6eb909) |
| 19 | Defects period over: retention released to Halden (anyone can trigger) | [`0xda6f20d4…3a3b`](https://explorer-test.qday.info/tx/0xda6f20d4d10afb5d3b45e5a0408a5786a83e037512f35ce376aa7c5519b73a3b) |
| 20 | Defects period over: retention released to Sparks Electrical (anyone can trigger) | [`0xe2a0186a…f499`](https://explorer-test.qday.info/tx/0xe2a0186a0ae69b25f11838ea7314cea7e987893af9db74554cad03801bcbf499) |
| 21 | Defects period over: retention released to Coldline HVAC (anyone can trigger) | [`0x461ff8b5…23fc`](https://explorer-test.qday.info/tx/0x461ff8b59480924fdbb56bd936c92cf43a25fbc2bb297efa8322c584149923fc) |
| 22 | Defects period over: retention released to Wireworks (anyone can trigger) | [`0x38e2fe22…d45b`](https://explorer-test.qday.info/tx/0x38e2fe222603c99da02488941a2dea7aa4d0f9447e0e77b451beb074fddad45b) |

## What to check

- Step 10 (client pays certificate #1): one transaction, four `Paid` events, one per party. Wireworks (tier 2) is paid by the contract directly, not by Sparks.
- Step 11 (Halden goes bust): afterwards Sparks', Wireworks' and Coldline's retention is unchanged; Halden's own earned retention is still released to Halden in the last steps.
- Steps 16–18: the claim reserved only Sparks' retention; the certifier's award moved $400 to the client and freed the rest.
- After the last release the contract holds exactly its `totalHeld()` (retention of other demo projects still in progress).

The explorer's contract verifier isn't working yet (per the starter kit), so the source is linked by commit instead.
