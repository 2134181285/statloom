import { parseFile } from "./data.js";
import { analyze } from "./engine.js";
self.onmessage = ({ data: d }) => {
  try {
    self.postMessage({
      result: d.file
        ? parseFile(d.file, d.name, d.sheet)
        : analyze(d.data, d.config),
    });
  } catch (e) {
    self.postMessage({ error: e.message || "无法读取文件，请检查格式。" });
  }
};
