package com.alshahd.hr;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationManager;
import android.os.Build;
import androidx.core.app.ActivityCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "SecurityPlugin")
public class SecurityPlugin extends Plugin {

    @PluginMethod
    public void checkMockLocation(PluginCall call) {
        JSObject ret = new JSObject();
        boolean isMock = false;
        
        try {
            Context context = getContext();
            
            // We require location permissions to check the Location object
            if (ActivityCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED && 
                ActivityCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                call.reject("Location permission not granted");
                return;
            }

            LocationManager locationManager = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
            
            // Check GPS Provider
            Location gpsLocation = locationManager.getLastKnownLocation(LocationManager.GPS_PROVIDER);
            if (gpsLocation != null) {
                isMock = checkIsMock(gpsLocation);
            }
            
            // If GPS location isn't mock (or is null), check Network Provider just in case
            if (!isMock) {
                Location netLocation = locationManager.getLastKnownLocation(LocationManager.NETWORK_PROVIDER);
                if (netLocation != null) {
                    isMock = checkIsMock(netLocation);
                }
            }

        } catch (Exception e) {
            call.reject("Error checking mock location: " + e.getMessage());
            return;
        }

        ret.put("isMock", isMock);
        call.resolve(ret);
    }

    private boolean checkIsMock(Location location) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return location.isMock();
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.JELLY_BEAN_MR2) {
            return location.isFromMockProvider();
        }
        return false;
    }
}
