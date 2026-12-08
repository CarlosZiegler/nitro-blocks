import { registerApp } from "nitro-ui-renderer";
import { CrashingScreen, crashDuringLaunch, crashLab, scheduleCrash } from "./crash-lab";
import { App } from "./App";

crashDuringLaunch();
scheduleCrash();
registerApp(crashLab === "js-render" ? CrashingScreen : App);
