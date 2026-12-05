# ML Kit downloads its handwriting model through WorkManager, whose Room database is created by
# reflection. Release builds shrink with R8 and would drop that constructor, crashing the app at
# start ("Failed to create an instance of androidx.work.impl.WorkDatabase").
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class androidx.work.impl.WorkDatabase_Impl { *; }
