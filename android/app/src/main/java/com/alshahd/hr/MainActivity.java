package com.alshahd.hr;

import android.os.Bundle;
import android.provider.Settings;
import android.app.AlertDialog;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import com.getcapacitor.BridgeActivity;
import java.util.List;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // ١. پشکنینی Developer Options (بەکاتی ڕاگیراوە بۆ تێستکردن بە Wi-Fi)
        /*
        int devOptions = Settings.Secure.getInt(this.getContentResolver(), Settings.Global.DEVELOPMENT_SETTINGS_ENABLED, 0);
        if (devOptions == 1) {
            showBlockDialog("بۆ پاراستنی سیستەم لە Fake GPS، ناتوانیت بەرنامەکە بەکاربهێنیت کاتێک Developer Options کراوەیە. تکایە لە ڕێکخستنەکانی مۆبایلەکەت دایبخە.");
            return;
        }
        */

        // ٢. پشکنین بۆ بەرنامەکانی Fake GPS
        if (isFakeGpsInstalled()) {
            showBlockDialog("بەرنامەی ساختەکردنی لۆکەیشن (Fake GPS) لەسەر مۆبایلەکەت دۆزرایەوە. تکایە بیسڕەوە بۆ ئەوەی بتوانیت سیستەمەکە بەکاربهێنیت.");
            return;
        }

    }

    private void showBlockDialog(String message) {
        new AlertDialog.Builder(this)
                .setTitle("سەرپێچی سیستەم")
                .setMessage(message)
                .setCancelable(false)
                .setPositiveButton("داخستن", (dialog, which) -> {
                    finishAffinity();
                    System.exit(0);
                })
                .show();
    }

    private boolean isFakeGpsInstalled() {
        PackageManager pm = getPackageManager();
        List<ApplicationInfo> packages = pm.getInstalledApplications(PackageManager.GET_META_DATA);

        for (ApplicationInfo applicationInfo : packages) {
            try {
                PackageInfo packageInfo = pm.getPackageInfo(applicationInfo.packageName, PackageManager.GET_PERMISSIONS);
                String[] requestedPermissions = packageInfo.requestedPermissions;

                if (requestedPermissions != null) {
                    for (String permission : requestedPermissions) {
                        if (permission.equals("android.permission.ACCESS_MOCK_LOCATION")
                                && !applicationInfo.packageName.equals(getPackageName())) {
                            return true;
                        }
                    }
                }
            } catch (PackageManager.NameNotFoundException e) {
                e.printStackTrace();
            }
        }
        return false;
    }
}