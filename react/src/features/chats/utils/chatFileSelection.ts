import { isAudioFile, MAX_FILE_SIZE, MAX_MEDIA_BATCH } from './chatHelpers';

// Splits a file-picker selection into files to queue and counts of rejected
// files. Pure: the caller decides which toast to show.
export const partitionSelectedFiles = (
  files: File[],
  { isAudioPicker, pendingCount }: { isAudioPicker: boolean; pendingCount: number }
) => {
  const sizeValidFiles = files.filter((file) => file.size <= MAX_FILE_SIZE);
  const oversizedCount = files.length - sizeValidFiles.length;
  const validFiles = isAudioPicker ? sizeValidFiles.filter(isAudioFile) : sizeValidFiles;
  const invalidAudioCount = isAudioPicker ? sizeValidFiles.length - validFiles.length : 0;
  const availableSlots = Math.max(0, MAX_MEDIA_BATCH - pendingCount);
  return {
    acceptedFiles: validFiles.slice(0, availableSlots),
    oversizedCount,
    invalidAudioCount,
    overBatch: validFiles.length > availableSlots,
  };
};
