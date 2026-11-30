export interface AudioExportEntry {
  title: string;
  sound_id: string;
  speed?: number;
}

export function formatAudioExportList(entries: AudioExportEntry[]): string {
  if (entries.length === 0) {
    return '[]';
  }

  const formattedItems = entries.map((entry) => {
    const lines = [
      `    title = ${JSON.stringify(entry.title)}`,
      `    sound_id = ${JSON.stringify(String(entry.sound_id))}`,
    ];
    if (entry.speed !== undefined) {
      lines.push(`    speed = ${entry.speed}`);
    }
    return `  {\n${lines.join(',\n')}\n  }`;
  });

  return `[\n${formattedItems.join(',\n')}\n]`;
}
