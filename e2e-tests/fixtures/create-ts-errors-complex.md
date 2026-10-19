Tests delete-rename-write order
<triad-delete path="src/main.tsx">
</triad-delete>
<triad-rename from="src/App.tsx" to="src/main.tsx">
</triad-rename>
<triad-write path="src/main.tsx" description="final main.tsx file.">
finalMainTsxFileWithError();
</triad-write>
EOM
