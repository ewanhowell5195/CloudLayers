#version 330
#extension GL_ARB_separate_shader_objects : require

#include <minecraft:fog.glsl>
#include <minecraft:dynamictransforms.glsl>
#include <minecraft:projection.glsl>
#include <minecraft:globals.glsl>
#include <minecraft:cloud_layers.glsl>

layout(location = 0) in float sphericalVertexDistance;
layout(location = 1) in float cylindricalVertexDistance;
layout(location = 2) in vec4 clipPos;

layout(location = 0) out vec4 fragColor;

const int LAYER_COUNT = 2;
const float LAYER_BOTTOM[LAYER_COUNT] = float[](320.0, 448.0);
const float LAYER_DRIFT[LAYER_COUNT] = float[](256.0, 512.0);
const float LAYER_ALPHA[LAYER_COUNT] = float[](0.5, 0.25);

const vec3 CELL_SIZE = vec3(12.0, 4.0, 12.0);
const float PATTERN_BLOCKS = 256.0 * 12.0;
const int MAX_STEPS = 160;
const float FADE_START = 1500.0;
const float FADE_END = 3000.0;

const float FACE_BOTTOM = 0.7;
const float FACE_NORTH_SOUTH = 0.8;
const float FACE_WEST_EAST = 0.9;

const vec3 NIGHT_TINT = vec3(25.0, 25.0, 38.0) / 255.0;
const float DAY_SKY_LUMA = 0.63;

vec2 trace_layer(vec3 rd, vec2 camXZ, float camY, float bottom, float drift) {
    if (rd.y <= 0.0 || camY >= bottom) return vec2(0.0);
    float tEnter = (bottom - camY) / rd.y;
    if (tEnter > FADE_END) return vec2(0.0);
    float tExit = min((bottom + CELL_SIZE.y - camY) / rd.y, FADE_END);

    vec2 dir = rd.xz / CELL_SIZE.xz;
    if (abs(dir.x) < 1e-6) dir.x = 1e-6;
    if (abs(dir.y) < 1e-6) dir.y = 1e-6;
    vec2 origin = camXZ / CELL_SIZE.xz + vec2(drift * GameTime, 0.0);
    vec2 p = origin + dir * tEnter;
    ivec2 cell = ivec2(floor(p));
    ivec2 stepDir = ivec2(sign(dir));
    vec2 invDir = 1.0 / dir;
    vec2 tDelta = abs(invDir);
    vec2 tMax = tEnter + (vec2(cell) + max(vec2(stepDir), vec2(0.0)) - p) * invDir;

    float t = tEnter;
    float shade = FACE_BOTTOM;
    for (int i = 0; i < MAX_STEPS; i++) {
        if (cloud_cell(cell.x, cell.y)) return vec2(shade, t);
        if (tMax.x < tMax.y) {
            t = tMax.x;
            tMax.x += tDelta.x;
            cell.x += stepDir.x;
            shade = FACE_WEST_EAST;
        } else {
            t = tMax.y;
            tMax.y += tDelta.y;
            cell.y += stepDir.y;
            shade = FACE_NORTH_SOUTH;
        }
        if (t > tExit) break;
    }
    return vec2(0.0);
}

vec3 view_ray() {
    vec2 ndc = clipPos.xy / clipPos.w;
    mat4 invProj = inverse(ProjMat);
    vec4 a = invProj * vec4(ndc, 1.0, 1.0);
    vec4 b = invProj * vec4(ndc, 0.5, 1.0);
    vec3 dir = a.xyz / a.w - b.xyz / b.w;
    if (dir.z > 0.0) dir = -dir;
    return normalize(transpose(mat3(ModelViewMat)) * dir);
}

void main() {
    vec3 rd = view_ray();
    vec2 camXZ = mod(vec2(CameraBlockPos.xz), PATTERN_BLOCKS) - CameraOffset.xz;
    float camY = float(CameraBlockPos.y) - CameraOffset.y;

    vec3 sky = ColorModulator.rgb;
    float day = clamp(dot(sky, vec3(0.3, 0.59, 0.11)) / DAY_SKY_LUMA, 0.0, 1.0);
    vec3 tint = mix(NIGHT_TINT, vec3(1.0), day);

    vec3 acc = vec3(0.0);
    float remaining = 1.0;
    for (int i = 0; i < LAYER_COUNT; i++) {
        vec2 hit = trace_layer(rd, camXZ, camY, LAYER_BOTTOM[i], LAYER_DRIFT[i]);
        if (hit.x <= 0.0) continue;
        float alpha = LAYER_ALPHA[i] * (1.0 - smoothstep(FADE_START, FADE_END, hit.y));
        acc += remaining * alpha * tint * hit.x;
        remaining *= 1.0 - alpha;
        if (remaining <= 0.001) break;
    }
    vec3 color = acc + remaining * sky;

    fragColor = apply_fog(vec4(color, ColorModulator.a), sphericalVertexDistance, cylindricalVertexDistance, 0.0, FogSkyEnd, FogSkyEnd, FogSkyEnd, FogColor);
}
