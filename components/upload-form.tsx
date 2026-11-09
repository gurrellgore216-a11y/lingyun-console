import { quickImportAction } from "@/lib/actions/import";
import type { AccountOption } from "@/lib/accounts";
import { PLATFORM_LABEL } from "@/lib/platforms";
import { NativeSelect } from "@/components/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function UploadForm({
  accounts,
  error,
}: {
  accounts: AccountOption[];
  error?: string;
}) {
  return (
    <form action={quickImportAction} className="grid gap-3">
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="grid gap-1.5">
        <Label htmlFor="import-account">导入到哪个账号</Label>
        <NativeSelect id="import-account" name="accountId" required defaultValue="">
          <option value="" disabled>
            请选择账号
          </option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.groupName} · {PLATFORM_LABEL[account.platform]} · {account.displayName}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="import-file">CSV 或 Excel（.xlsx），含飞书导出的表</Label>
        <Input id="import-file" name="file" type="file" accept=".csv,.xlsx,text/csv" required />
      </div>
      <p className="text-xs text-muted-foreground">
        表头能对上的列会自动写入这个账号。同一作品再导一次不会复制。只有标题或发布时间对不上时，才会请你补那一两列。
      </p>
      <Button id="upload-button" type="submit">
        导入
      </Button>
    </form>
  );
}
