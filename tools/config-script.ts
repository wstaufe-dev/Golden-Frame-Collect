/**
 * The exported math as a script, for the offline game: opened straight from
 * the folder (file://), a browser will load a sibling .js file but not a
 * .json one. The VBA export writes the same text (ProtoTools.bas, ConfigScript).
 */
export const CONFIG_GLOBAL = 'GOLDEN_FRAME_COLLECT_CONFIG';

export function configScript(json: string): string {
  return `// Golden Frame Collect math, exported from the workbook. Generated: do not edit.\nwindow.${CONFIG_GLOBAL} = ${json.trimEnd()};\n`;
}
