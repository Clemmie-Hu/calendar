import React, { useEffect, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type SubmitHandler } from 'react-hook-form';
import { z } from 'zod';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { CalendarEvent } from '@/types';
import { logger } from '@/lib/logger';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Calendar } from '@/components/ui/calendar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Image } from '@/components/ui/image';
import {
  getCalendarErrorMessage,
  useCreateEvent,
  useUpdateEvent,
} from '@/api/calendar';
import { formatDateKey, formatDayLabel, parseDateKey } from './calendar-utils';

const CONTENT_MAX_LENGTH = 300;
const TITLE_MAX_LENGTH = 200;
/** 本地版没有对象存储，配图压到 1000px 以内以 data URL 存进 SQLite */
const MAX_IMAGE_EDGE = 1000;

const toCompressedDataUrl = async (file: File): Promise<string> => {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(
    1,
    MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height),
  );
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法创建画布');
  context.drawImage(bitmap, 0, 0, width, height);
  if (typeof bitmap.close === 'function') bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.82);
};

const eventFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, '请填写日程标题')
    .max(TITLE_MAX_LENGTH, `标题最多 ${TITLE_MAX_LENGTH} 字`),
  eventDate: z.string().min(1, '请选择日程日期'),
  content: z
    .string()
    .max(CONTENT_MAX_LENGTH, `内容最多 ${CONTENT_MAX_LENGTH} 字`),
});

type EventFormValues = z.infer<typeof eventFormSchema>;

interface EventFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultDate: string;
  event: CalendarEvent | null;
}

const EventForm: React.FC<EventFormProps> = ({
  open,
  onOpenChange,
  defaultDate,
  event,
}) => {
  const createEvent = useCreateEvent();
  const updateEvent = useUpdateEvent();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState<boolean>(false);

  const form = useForm<EventFormValues>({
    resolver: zodResolver(eventFormSchema),
    defaultValues: { title: '', eventDate: defaultDate, content: '' },
  });

  const contentValue: string = form.watch('content') ?? '';
  const isSubmitting = createEvent.isPending || updateEvent.isPending;
  const submitLabel: string = isSubmitting
    ? '保存中'
    : event
      ? '保存修改'
      : '添加日程';

  useEffect(() => {
    if (!open) return;
    form.reset({
      title: event?.title ?? '',
      eventDate: event?.eventDate ?? defaultDate,
      content: event?.content ?? '',
    });
    setImageUrl(event?.imageUrl ?? null);
  }, [open, event, defaultDate, form]);

  const handleUpload = async (
    changeEvent: React.ChangeEvent<HTMLInputElement>,
  ): Promise<void> => {
    const file = changeEvent.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const dataUrl = await toCompressedDataUrl(file);
      setImageUrl(dataUrl);
      toast.success('图片已添加');
    } catch (error) {
      logger.error('读取日程配图失败', error);
      toast.error('图片读取失败，换一张试试');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const onSubmit: SubmitHandler<EventFormValues> = (values) => {
    const content = values.content.trim();
    const shared = {
      title: values.title.trim(),
      content: content ? content : null,
      imageUrl,
      eventDate: values.eventDate,
    };
    const onSuccess = (): void => {
      toast.success(event ? '日程已更新' : '日程已添加');
      onOpenChange(false);
    };
    const onError = (error: unknown): void => {
      logger.error('保存日程失败', error);
      toast.error(getCalendarErrorMessage(error, '保存日程失败，请稍后重试'));
    };

    if (event) {
      updateEvent.mutate({ id: event.id, ...shared }, { onSuccess, onError });
      return;
    }
    createEvent.mutate(shared, { onSuccess, onError });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display">
            {event ? '编辑日程' : '添加日程'}
          </DialogTitle>
          <DialogDescription>
            写下标题和日期，内容和配图可以稍后补充。
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            noValidate
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-4"
          >
            <FormField
              control={form.control}
              name="title"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    标题{' '}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </FormLabel>
                  <FormControl>
                    <Input
                      placeholder="例如：给阳台的绿萝换盆"
                      maxLength={TITLE_MAX_LENGTH}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="eventDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    日期{' '}
                    <span aria-hidden="true" className="text-destructive">
                      *
                    </span>
                  </FormLabel>
                  <Popover>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          type="button"
                          variant="outline"
                          className="w-full justify-start font-normal"
                        >
                          {field.value
                            ? formatDayLabel(field.value)
                            : '请选择日期'}
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={
                          field.value ? parseDateKey(field.value) : undefined
                        }
                        onSelect={(next: Date | undefined) => {
                          if (next) field.onChange(formatDateKey(next));
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="content"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>内容</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="补充一点细节，最多 300 字"
                      rows={5}
                      maxLength={CONTENT_MAX_LENGTH}
                      {...field}
                    />
                  </FormControl>
                  <p className="tnum text-right text-xs text-muted-foreground">
                    {contentValue.length}/{CONTENT_MAX_LENGTH}
                  </p>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid gap-2">
              <span className="text-sm font-medium text-foreground">
                配图（可选）
              </span>
              {imageUrl ? (
                <div className="space-y-2">
                  <Image
                    src={imageUrl}
                    alt="日程配图预览"
                    width={480}
                    height={270}
                    sizes="(max-width: 640px) 100vw, 480px"
                    className="h-40 w-full rounded-lg object-cover"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label="移除已上传的配图"
                    onClick={() => setImageUrl(null)}
                  >
                    <Trash2 />
                    移除配图
                  </Button>
                </div>
              ) : (
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(changeEvent) => {
                      void handleUpload(changeEvent);
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    aria-label="上传日程配图"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {uploading ? <Loader2 className="animate-spin" /> : <ImagePlus />}
                    {uploading ? '上传中' : '选择图片'}
                  </Button>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                aria-label="关闭表单"
                onClick={() => onOpenChange(false)}
              >
                取消
              </Button>
              <Button type="submit" disabled={isSubmitting || uploading}>
                {submitLabel}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default EventForm;
