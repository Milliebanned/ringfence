// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ringfence} from "../src/Ringfence.sol";

/// @notice Deploy Ringfence against tUSD8 on Aevum testnet (or TOKEN=<addr> elsewhere).
contract DeployRingfence is Script {
    address constant TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;

    function run() external returns (Ringfence rf) {
        address token = vm.envOr("TOKEN", TUSD8);
        vm.startBroadcast();
        rf = new Ringfence(IERC20(token));
        vm.stopBroadcast();
        console.log("Ringfence:", address(rf));
        console.log("Token:", token);
    }
}
