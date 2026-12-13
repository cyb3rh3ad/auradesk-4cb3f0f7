import { formatAllowance } from '@/lib/plans';
import { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { useFiles, FileItem } from '@/hooks/useFiles';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { Upload, Download, Trash2, Loader2, FileText, HardDrive, Image, Film, Music, Code, Eye, X, LayoutGrid, LayoutList, Search, SortAsc, SortDesc, Clock, FileIcon, RefreshCw, AlertCircle } from 'lucide-react';
import { format } from 'date-fns';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';
import { motion, AnimatePresence } from 'framer-motion';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { canPreview, fileKind, FileKind, formatFileSize } from '@/lib/fileNames';

const ICONS: Record<FileKind, typeof FileText> = {
  image: Image,
  video: Film,
  audio: Music,
  code: Code,
  pdf: FileText,
  other: FileText,
};

type ViewMode = 'list' | 'grid';
type SortBy = 'name' | 'date' | 'size';
type SortDir = 'asc' | 'desc';

/** Shown on touch screens, where there is no pointer to hover with; revealed on hover elsewhere. */
const HOVER_ONLY = '[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100 transition-opacity';

const Files = () => {
  const { files, loading, loadFailed, storageUsage, upload, uploadFiles, cancelUpload, retryUpload, download, cancelDownload, fileLink, fileBlob, downloadFile, deleteFile, refetch } = useFiles();
  const [fileToDelete, setFileToDelete] = useState<FileItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [preview, setPreview] = useState<{ file: FileItem; url: string | null } | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try { return (localStorage.getItem('auradesk-files-view') as ViewMode) || 'list'; } catch { return 'list'; }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const requestedThumbs = useRef(new Set<string>());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragCounter = useRef(0);
  const uploading = !!upload;

  // Small pictures for image files in the grid.
  useEffect(() => {
    if (viewMode !== 'grid') return;
    const missing = files.filter((f) => fileKind(f.name) === 'image' && !f.parts && !requestedThumbs.current.has(f.path));
    missing.forEach((f) => requestedThumbs.current.add(f.path));
    missing.forEach(async (f) => {
      const url = await fileLink(f);
      if (url) setThumbnails((prev) => ({ ...prev, [f.path]: url }));
      else requestedThumbs.current.delete(f.path);
    });
  }, [files, viewMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const setViewModeAndSave = (mode: ViewMode) => {
    setViewMode(mode);
    try { localStorage.setItem('auradesk-files-view', mode); } catch { /* private mode */ }
  };

  const filteredFiles = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const result = files.filter((f) => f.name.toLowerCase().includes(query));
    result.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'name') cmp = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
      else if (sortBy === 'date') cmp = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      else cmp = a.size - b.size;
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return result;
  }, [files, searchQuery, sortBy, sortDir]);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    await uploadFiles(picked);
  };

  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer?.types || []).includes('Files');

  const handleDrop = useCallback(async (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    setIsDragging(false);
    dragCounter.current = 0;
    await uploadFiles(Array.from(e.dataTransfer.files));
  }, [uploadFiles]);

  const handleDragEnter = (e: React.DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); dragCounter.current++; setIsDragging(true); };
  const handleDragLeave = (e: React.DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); dragCounter.current = Math.max(0, dragCounter.current - 1); if (dragCounter.current === 0) setIsDragging(false); };
  const handleDragOver = (e: React.DragEvent) => { if (hasFiles(e)) e.preventDefault(); };

  const closePreview = () => {
    setPreview((current) => {
      if (current?.url?.startsWith('blob:')) URL.revokeObjectURL(current.url);
      return null;
    });
  };

  const handlePreview = async (file: FileItem) => {
    setPreview({ file, url: null });
    try {
      // A PDF is loaded into the page first: the browser refuses to frame the storage address.
      const url = fileKind(file.name) === 'pdf'
        ? URL.createObjectURL(new Blob([await fileBlob(file)], { type: 'application/pdf' }))
        : await fileLink(file);
      if (!url) throw new Error('No link');
      setPreview((current) => {
        if (current?.file.id === file.id) return { file, url };
        if (url.startsWith('blob:')) URL.revokeObjectURL(url);
        return current;
      });
    } catch (error) {
      console.error('Error opening file:', error);
      setPreview(null);
      toast({ title: 'Could not open the file', description: 'Please try again.', variant: 'destructive' });
    }
  };

  const openFile = (file: FileItem) => (canPreview(file.name) && !file.parts ? handlePreview(file) : downloadFile(file));

  const handleDelete = async () => {
    if (!fileToDelete) return;
    setDeleting(true);
    await deleteFile(fileToDelete);
    setDeleting(false);
    setFileToDelete(null);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const usedBytes = storageUsage?.usedBytes ?? files.reduce((sum, f) => sum + f.size, 0);
  const storagePercentage = storageUsage ? Math.min(100, (usedBytes / storageUsage.limitBytes) * 100) : 0;
  const previewKind = preview ? fileKind(preview.file.name) : 'other';

  return (
    <div
      className="flex flex-col h-full min-h-0 p-4 md:p-6 gap-4 md:gap-6 relative"
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <AnimatePresence>
        {isDragging && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-50 bg-primary/10 border-2 border-dashed border-primary rounded-2xl flex items-center justify-center backdrop-blur-sm pointer-events-none"
          >
            <div className="text-center">
              <Upload className="w-16 h-16 text-primary mx-auto mb-3 animate-bounce" />
              <p className="text-xl font-bold text-primary">Drop files here</p>
              <p className="text-sm text-muted-foreground">Release to upload</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-2xl md:text-3xl font-bold">Cloud Storage</h2>
          <p className="text-sm text-muted-foreground">{files.length} file{files.length !== 1 ? 's' : ''} • {formatFileSize(usedBytes)} used</p>
        </div>
        <div className="shrink-0">
          <input ref={fileInputRef} type="file" onChange={handleFileSelect} className="hidden" multiple data-testid="file-input" />
          <Button onClick={() => fileInputRef.current?.click()} disabled={uploading}>
            {uploading ? (
              <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Uploading...</>
            ) : (
              <><Upload className="w-4 h-4 mr-2" />Upload</>
            )}
          </Button>
        </div>
      </div>

      {/* Storage bar */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5"><HardDrive className="w-3.5 h-3.5" /> Storage</span>
          <span>{formatFileSize(usedBytes)}{storageUsage ? ` of ${formatAllowance(storageUsage.limitBytes)}` : ''}</span>
        </div>
        <Progress value={storagePercentage} className="h-1.5" />
      </div>

      {/* A massive file being fetched and put back together */}
      {download && (
        <div className="rounded-xl border bg-card/60 p-3 space-y-2" role="status" data-testid="download-progress">
          <div className="flex items-center gap-3">
            <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">Downloading {download.name}</p>
              <p className="text-xs text-muted-foreground">{download.percent}% • {download.note}</p>
            </div>
            <Button variant="ghost" size="sm" onClick={cancelDownload}>Cancel</Button>
          </div>
          <Progress value={download.percent} className="h-1.5" />
        </div>
      )}

      {/* Upload in progress */}
      {upload && (
        <div className="rounded-xl border bg-card/60 p-3 space-y-2" role="status" data-testid="upload-progress">
          <div className="flex items-center gap-3">
            <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">{upload.name}</p>
              <p className="text-xs text-muted-foreground">
                {upload.total > 1 ? `${upload.done} of ${upload.total} done • ` : ''}{upload.percent}% • {upload.note}
              </p>
            </div>
            {upload.failed > 0 && <Button variant="outline" size="sm" onClick={retryUpload}>Retry</Button>}
            <Button variant="ghost" size="sm" onClick={cancelUpload}>Cancel</Button>
          </div>
          <Progress value={upload.percent} className="h-1.5" />
          <p className="text-xs text-muted-foreground">You can leave this screen. Interrupted uploads resume when AuraDesk reopens.</p>
        </div>
      )}

      {/* Search + view controls */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search files..."
            aria-label="Search files"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="pl-9 h-9 bg-muted/30"
          />
          {searchQuery && (
            <Button variant="ghost" size="icon" aria-label="Clear search" className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7" onClick={() => setSearchQuery('')}>
              <X className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" aria-label="Sort files" className="h-9 w-9 shrink-0">
              {sortDir === 'asc' ? <SortAsc className="w-4 h-4" /> : <SortDesc className="w-4 h-4" />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => { setSortBy('name'); setSortDir(prev => sortBy === 'name' ? (prev === 'asc' ? 'desc' : 'asc') : 'asc'); }}>
              <FileIcon className="w-4 h-4 mr-2" /> Name {sortBy === 'name' && (sortDir === 'asc' ? '↑' : '↓')}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => { setSortBy('date'); setSortDir(prev => sortBy === 'date' ? (prev === 'asc' ? 'desc' : 'asc') : 'desc'); }}>
              <Clock className="w-4 h-4 mr-2" /> Date {sortBy === 'date' && (sortDir === 'asc' ? '↑' : '↓')}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => { setSortBy('size'); setSortDir(prev => sortBy === 'size' ? (prev === 'asc' ? 'desc' : 'asc') : 'desc'); }}>
              <HardDrive className="w-4 h-4 mr-2" /> Size {sortBy === 'size' && (sortDir === 'asc' ? '↑' : '↓')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="flex items-center border rounded-lg overflow-hidden shrink-0">
          <Button
            variant={viewMode === 'list' ? 'secondary' : 'ghost'}
            size="icon"
            aria-label="List view"
            aria-pressed={viewMode === 'list'}
            className="h-9 w-9 rounded-none"
            onClick={() => setViewModeAndSave('list')}
          >
            <LayoutList className="w-4 h-4" />
          </Button>
          <Button
            variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
            size="icon"
            aria-label="Grid view"
            aria-pressed={viewMode === 'grid'}
            className="h-9 w-9 rounded-none"
            onClick={() => setViewModeAndSave('grid')}
          >
            <LayoutGrid className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Files */}
      <div className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1 pb-1">
        {loadFailed ? (
          <div className="text-center py-12 text-muted-foreground space-y-3">
            <AlertCircle className="w-12 h-12 mx-auto opacity-50" />
            <p className="font-medium">Could not load your files</p>
            <Button variant="outline" onClick={() => refetch()}><RefreshCw className="w-4 h-4 mr-2" />Try again</Button>
          </div>
        ) : filteredFiles.length === 0 ? (
          searchQuery ? (
            <div className="text-center py-12 text-muted-foreground">
              <Search className="w-12 h-12 mx-auto mb-3 opacity-50" />
              <p className="font-medium break-words">No files matching "{searchQuery}"</p>
              <p className="text-sm mt-1">Try a different search term</p>
            </div>
          ) : (
            <Card className="border-dashed border-2 cursor-pointer hover:border-primary/50 transition-colors" onClick={() => fileInputRef.current?.click()}>
              <CardContent className="pt-6 text-center space-y-2">
                <Upload className="w-12 h-12 mx-auto text-muted-foreground" />
                <h3 className="text-lg font-semibold">No files yet</h3>
                <p className="text-sm text-muted-foreground">Drag & drop files here or click to upload</p>
              </CardContent>
            </Card>
          )
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {filteredFiles.map((file) => {
              const Icon = ICONS[fileKind(file.name)];
              const thumbUrl = thumbnails[file.path];
              return (
                <div
                  key={file.id}
                  data-testid="file-item"
                  className="group relative rounded-xl border bg-card/50 hover:bg-card hover:shadow-lg transition-all overflow-hidden"
                >
                  <button
                    type="button"
                    className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
                    aria-label={`Open ${file.name}`}
                    onClick={() => openFile(file)}
                  >
                    <div className="aspect-square flex items-center justify-center bg-muted/30 overflow-hidden">
                      {thumbUrl ? (
                        <img src={thumbUrl} alt="" className="w-full h-full object-cover" loading="lazy" />
                      ) : (
                        <Icon className="w-10 h-10 text-muted-foreground/50" />
                      )}
                    </div>
                    <div className="p-2.5 min-w-0">
                      <p className="text-xs font-medium truncate" title={file.name}>{file.name}</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">{formatFileSize(file.size)}</p>
                    </div>
                  </button>
                  <div className={`absolute top-1.5 right-1.5 flex gap-1 ${HOVER_ONLY} focus-within:!opacity-100`}>
                    <Button variant="secondary" size="icon" aria-label={`Download ${file.name}`} className="h-8 w-8 rounded-lg shadow-md" onClick={() => downloadFile(file)}>
                      <Download className="w-3.5 h-3.5" />
                    </Button>
                    <Button variant="destructive" size="icon" aria-label={`Delete ${file.name}`} className="h-8 w-8 rounded-lg shadow-md" onClick={() => setFileToDelete(file)}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-1.5">
            {filteredFiles.map((file) => {
              const Icon = ICONS[fileKind(file.name)];
              return (
                <Card key={file.id} data-testid="file-item" className="hover:shadow-md transition-shadow group border-border/50">
                  <CardContent className="p-3 md:p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className="p-2 rounded-lg bg-primary/10 shrink-0">
                          <Icon className="w-5 h-5 text-primary" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate text-sm" title={file.name}>{file.name}</p>
                          <div className="flex items-center gap-3 text-xs text-muted-foreground">
                            <span>{formatFileSize(file.size)}</span>
                            <span className="hidden sm:inline">{format(new Date(file.created_at), 'PPp')}</span>
                            <span className="sm:hidden">{format(new Date(file.created_at), 'PP')}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {canPreview(file.name) && !file.parts && (
                          <Button variant="ghost" size="icon" aria-label={`Open ${file.name}`} className={`h-9 w-9 ${HOVER_ONLY}`} onClick={() => handlePreview(file)}>
                            <Eye className="w-4 h-4" />
                          </Button>
                        )}
                        <Button variant="ghost" size="icon" aria-label={`Download ${file.name}`} className="h-9 w-9" onClick={() => downloadFile(file)}>
                          <Download className="w-4 h-4" />
                        </Button>
                        <Button variant="ghost" size="icon" aria-label={`Delete ${file.name}`} className="h-9 w-9" onClick={() => setFileToDelete(file)}>
                          <Trash2 className="w-4 h-4 text-destructive" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Preview */}
      <Dialog open={!!preview} onOpenChange={(open) => { if (!open) closePreview(); }}>
        <DialogContent className="max-w-4xl p-0 overflow-hidden">
          <div className="p-4 pr-12 border-b flex items-center justify-between gap-3 min-w-0">
            <DialogTitle className="text-base font-medium truncate">{preview?.file.name}</DialogTitle>
            <DialogDescription className="sr-only">File preview</DialogDescription>
            {preview && (
              <Button variant="outline" size="sm" className="shrink-0" onClick={() => downloadFile(preview.file)}>
                <Download className="w-4 h-4 mr-2" />Download
              </Button>
            )}
          </div>
          <div className="flex items-center justify-center p-4 min-h-[12rem] max-h-[75dvh] overflow-auto">
            {!preview?.url ? (
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            ) : previewKind === 'pdf' ? (
              <iframe src={preview.url} title={preview.file.name} className="w-full h-[70dvh] rounded" />
            ) : previewKind === 'video' ? (
              <video src={preview.url} controls playsInline className="max-w-full max-h-[70dvh] rounded" />
            ) : previewKind === 'audio' ? (
              <audio src={preview.url} controls className="w-full" />
            ) : (
              <img src={preview.url} alt={preview.file.name} className="max-w-full max-h-[70dvh] object-contain rounded" />
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!fileToDelete} onOpenChange={(open) => { if (!open && !deleting) setFileToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete file</AlertDialogTitle>
            <AlertDialogDescription className="break-words">
              "{fileToDelete?.name}" will be deleted for good. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={deleting} onClick={(e) => { e.preventDefault(); handleDelete(); }}>
              {deleting ? 'Deleting...' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default Files;
