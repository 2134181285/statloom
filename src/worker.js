import { parseFile } from "./data.js";
import { analyze } from "./engine.js";
import { automate } from "./auto.js";
self.onmessage = ({ data: d }) => {
  try {
    self.postMessage({
      result: d.file
        ? parseFile(d.file, d.name, d.sheet)
        : d.auto
          ? automate(
              d.data,
              (progress) => self.postMessage({ progress }),
              d.focus,
            )
          : analyze(d.data, d.config),
    });
  } catch (e) {
    self.postMessage({ error: e.message || "无法读取文件，请检查格式。" });
  }
};
