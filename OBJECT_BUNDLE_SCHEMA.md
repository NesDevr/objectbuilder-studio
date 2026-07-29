# Object bundle schema

ObjectBuilder Studio exports portable UTF-8 JSON files named `*.obs-object.json`.

```json
{
  "format": "objectbuilder-studio-object",
  "schemaVersion": 1,
  "category": "item",
  "properties": [{ "flag": 22, "name": "light", "value": { "level": 7, "color": 215 } }],
  "frameGroups": [{
    "type": 0, "width": 1, "height": 1, "exactSize": 32,
    "layers": 1, "patternX": 1, "patternY": 1, "patternZ": 1, "frames": 1,
    "spriteIds": [12]
  }]
}
```

Object IDs and source byte offsets are intentionally omitted. Import appends the object to its category and assigns the next contiguous ID. Every property payload, dimension, animation record, sprite count, and sprite reference is validated against the currently loaded SPR before the editing session changes.
